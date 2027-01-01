"""
What the web page asks of molprops: JSON text in, JSON text out.

One molecule at a time. Every number, warning and error comes from molprops;
nothing here has a value of its own.
"""

import dataclasses
import json
import math
import os
import tempfile
import warnings
from typing import Any

import numpy as np

from molprops import PROPERTIES, Molecule, MolpropsError, MolpropsWarning, NoValueError
from molprops.constants import P_ATM, PROGRAM, T_REF, VERSION
from molprops.databank import find_data
from molprops.fitters import FITTERS
from molprops.fitting import Fit
from molprops.properties import get_sources

# points of each curve of the plot
N_CURVE = 61

_molecule: Molecule | None = None

# the stand-ins of this molecule, by property and chosen method
_chosen: dict[tuple[str, str], "_Chosen"] = {}


class _ChosenEstimate:
	"""
	The estimates of a molecule, with the method chosen in the page for one property.
	"""
	def __init__(self, estimate: Any, key: str, method: str) -> None:
		self._real, self._key, self._method = estimate, key, method

	def __getattr__(self, name: str) -> Any:
		return getattr(self._real, name)

	def calc(self, key: str, T: float = T_REF, P: float = P_ATM) -> tuple[float, str] | None:
		if key != self._key:
			return self._real.calc(key, T, P)
		return next((found for found in self._real.calc_all(key, T, P) if found[1] == self._method), None)


class _Chosen:
	"""
	A molecule as its Fit sees it, with the chosen method for one property; the molecule itself does not change.
	"""
	def __init__(self, molecule: Molecule, key: str, method: str) -> None:
		self._real = molecule
		# Fit checks that _estimate is still the one it was made with
		self.estimate = self._estimate = _ChosenEstimate(molecule.estimate, key, method)
		row = molecule.data[key]
		value, label = self.estimate.calc(key, row["T [K]"]) or (None, None)
		self.data = {**molecule.data, key: {**row, "Est Data": value, "Est Method": label}}
		self.fit = Fit(self)  # pyright: ignore[reportArgumentType]

	def __getattr__(self, name: str) -> Any:
		return getattr(self._real, name)


def _plain(value: Any) -> Any:
	"""
	JSON has no NaN, infinity or numpy numbers: None or a float.
	"""
	if isinstance(value, dict):
		return {key: _plain(item) for key, item in value.items()}
	if isinstance(value, (list, tuple)):
		return [_plain(item) for item in value]
	if value is None or isinstance(value, (str, bool, int)):
		return value
	number = float(value)
	return number if math.isfinite(number) else None


def _answer(call: Any, *args: Any) -> str:
	"""
	Run a call: its result, or the error with its own name and text.
	"""
	try:
		found = call(*args)
	except Exception as error:  # noqa: BLE001
		# not only MolpropsError: a crash must reach the page too
		found = {"error": [type(error).__name__, str(error)]}
	return json.dumps(_plain(found), allow_nan=False)


def _current() -> Molecule:
	if _molecule is None:
		raise NoValueError("No structure defined: call from_smiles first")
	return _molecule


def _to_fit(key: str, method: str) -> Any:
	"""
	The molecule, or its stand-in with the chosen method; '' is the method of molprops.
	"""
	molecule = _current()
	if not method:
		return molecule
	if (key, method) not in _chosen:
		_chosen[key, method] = _Chosen(molecule, key, method)
	return _chosen[key, method]


def _fitted_sources(key: str) -> list[dict[str, str]]:
	"""
	The sources of a property that Fit accepts, in databank order.
	"""
	found = get_sources(key)
	if PROPERTIES[key].need == "scalar" or not isinstance(found, list):
		return []
	return [{"name": entry.name, "equation": entry.equation} for entry in found if entry.equation in FITTERS]


def meta() -> str:
	"""
	What does not depend on the molecule.
	"""
	return _answer(lambda: {
		"version": VERSION,
		"program": PROGRAM,
		"T_ref": T_REF,
		"P_atm": P_ATM,
		"properties": {
			key: {
				"unit": entry.unit,
				"point": entry.need == "point",
				"sources": _fitted_sources(key),
			}
			for key, entry in PROPERTIES.items()
		},
	})


def _limits(molecule: Molecule) -> list[float] | None:
	"""
	Default range of a fit, before the limits of the source.
	"""
	try:
		T_m, T_c = molecule.get_best("T_m"), molecule.get_best("T_c")
	except NoValueError:
		return None
	return [max(T_m, 0.4 * T_c), 0.98 * T_c]


def sync(text: str) -> str:
	"""
	Build the molecule again from the inputs of the page.
	"""
	return _answer(_sync, json.loads(text))


def _sync(state: dict[str, Any]) -> dict[str, Any]:
	global _molecule
	_molecule = None
	_chosen.clear()

	molecule = Molecule(state["name"] or None)
	messages: list[list[str]] = []

	with warnings.catch_warnings(record=True) as caught:
		warnings.simplefilter("always")
		molecule.from_smiles(state["smiles"])

		try:
			molecule.add_data({key: tuple(value) if isinstance(value, list) else value for key, value in state["data"].items()})
		except MolpropsError as error:
			messages.append([type(error).__name__, str(error)])

		# the T of the rows without data, as a direct edit of the table
		for key, T in state["T"].items():
			if key not in state["data"]:
				molecule.data[key]["T [K]"] = float(T)

		# a molecule can be missing from the databank, or not be estimated
		for wanted, call in ((state["db"], molecule.add_dbdata), (state["est"], molecule.add_estimate)):
			if not wanted:
				continue
			try:
				call("all")
			except MolpropsError as error:
				messages.append([type(error).__name__, str(error)])

		rows = molecule.get_data("all")

		# every method of the estimated rows, the one in the table first
		methods = {
			key: molecule.estimate.calc_all(key, T_REF if row["T [K]"] is None else row["T [K]"])
			for key, row in rows.items() if row["Est Data"] is not None
		}

	# each step repeats some warnings: the last word of each kind counts
	last: dict[str, list[str]] = {}
	for item in caught:
		if issubclass(item.category, MolpropsWarning):
			name, message = item.category.__name__, str(item.message)
			last[f"{name}: {message}" if name == "DatabankWarning" else name] = [name, message]

	_molecule = molecule
	return {
		"label": molecule.label,
		"formula": molecule.formula,
		"molweight": molecule.molweight,
		"type": molecule.chemical_type,
		"families": molecule.functional_groups,
		"groups": molecule.estimate.groups,
		"inchi": molecule.inchi,
		"inchikey": molecule.inchikey,
		"smiles": molecule.smiles,
		"cas": molecule.cas,
		"rows": rows,
		"methods": methods,
		"limits": _limits(molecule),
		"messages": messages + list(last.values()),
	}


def _range(T_range: Any) -> tuple[float, float] | None:
	return None if T_range is None else (T_range[0], T_range[1])


def _results(molecule: Any, key: str, source: str, T_range: Any) -> Any:
	# the notes of the results are the text of the FitWarning
	with warnings.catch_warnings():
		warnings.simplefilter("ignore", MolpropsWarning)
		return molecule.fit.get_results(key, source, _range(T_range))


def fit(key: str, source: str, T_range: str, method: str = "") -> str:
	"""
	One fit with its curves: fitted, estimated, databank.
	"""
	return _answer(_fit, key, source, json.loads(T_range), method)


def _fit(key: str, source: str, T_range: Any, method: str) -> dict[str, Any]:
	molecule = _to_fit(key, method)
	results = _results(molecule, key, source, T_range)
	T = [float(value) for value in np.linspace(results.T_min, results.T_max, N_CURVE)]
	T[0], T[-1] = results.T_min, results.T_max

	def value(found: Any) -> float | None:
		return None if found is None else found[0]

	def databank(T_i: float) -> float | None:
		if molecule.cas is None:
			return None
		found = find_data(molecule.cas, key, T_i, molecule.molweight, results.source)
		return found[0] if found is not None and found[1] == results.source else None

	molecule.estimate.clear_notes()
	estimated = [value(molecule.estimate.calc(key, T_i)) for T_i in T]
	molecule.estimate.clear_notes()

	row = molecule.data[key]
	inside = row["T [K]"] is not None and results.T_min <= row["T [K]"] <= results.T_max
	return {
		**dataclasses.asdict(results),
		"T": T,
		"fitted": [value(molecule.fit.calc(key, source, T_i, _range(T_range))) for T_i in T],
		"estimated": estimated,
		"databank": [databank(T_i) for T_i in T],
		"row": [row["T [K]"], row["Est Data"]] if inside and row["Est Data"] is not None else None,
	}


def compare(key: str, source: str, T_range: str, method: str = "") -> str:
	"""
	Quality of one fit, for the comparison of the sources.
	"""
	def call() -> dict[str, Any]:
		results = _results(_to_fit(key, method), key, source, json.loads(T_range))
		return {"max_dev": results.max_dev, "notes": results.notes, "converged": results.converged, "T_min": results.T_min, "T_max": results.T_max}

	return _answer(call)


def fit_value(key: str, source: str, T_range: str, T: float, method: str = "") -> str:
	"""
	Fitted value at T; None outside the range.
	"""
	def call() -> dict[str, Any]:
		molecule = _to_fit(key, method)
		_results(molecule, key, source, json.loads(T_range))
		fitted = molecule.fit.calc(key, source, float(T), _range(json.loads(T_range)))
		return {"value": None if fitted is None else fitted[0]}

	return _answer(call)


def export(filetype: str) -> str:
	"""
	The file molprops writes, as its name and text.
	"""
	def call() -> dict[str, str]:
		molecule = _current()
		with tempfile.TemporaryDirectory() as folder:
			here = os.getcwd()
			os.chdir(folder)
			try:
				path = molecule.export(filetype)
				return {"name": path.name, "text": path.read_text(encoding="utf-8")}
			finally:
				os.chdir(here)

	return _answer(call)


__all__ = ["compare", "export", "fit", "fit_value", "meta", "sync"]
