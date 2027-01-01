__all__ = [
	"Fit",
	"FitResults",
	"calc_statistics",
	"calc_uncertainties",
]

import math
import warnings
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

import numpy as np
from scipy.stats import t as student_t

from .constants import FIT_MAX_DEV, T_REF
from .databank import call_equation, from_source, table_range, to_source
from .errors import FitError, FitWarning, StaleError, warn
from .fitters import FITTERS
from .properties import PROPERTIES, Source, check_key, get_sources
from .report import print_fit_results
from .utils import Result, check_float, positive

# type hints only: avoids a circular import
if TYPE_CHECKING:
	from .molecule import Molecule

# points of the estimated curve
N_POINTS = 50

# weight of the table point, against 1 per curve point
PIN = 1e3

# smallest ratio of singular values of a usable Jacobian
SINGULAR = 1e-10


@dataclass(frozen=True)
class FitResults:
	"""
	A fitted correlation, its quality and its uncertainties.
	"""

	key: str
	source: str
	equation: str
	methods: tuple[str, ...]
	parameters: dict[str, float]
	fixed: dict[str, float]
	unused: tuple[str, ...]
	errors: dict[str, float | None]
	intervals: dict[str, tuple[float, float] | None]
	T_min: float
	T_max: float
	n_points: int
	n_parameters: int
	dof: int
	R2: float | None
	adj_R2: float | None
	RMSE: float
	MAE: float
	AAD: float
	max_dev: float
	AIC: float | None
	BIC: float | None
	converged: bool
	notes: tuple[str, ...]
	uncertainty: str | None


class Fit:
	"""
	Databank correlations fitted to the estimates.
	"""

	def __init__(self, molecule: "Molecule") -> None:
		self._molecule = molecule
		self._estimate = molecule.estimate
		self._cache: dict[tuple[Any, ...], FitResults] = {}

	def get_coefficients(self, key: str, source: str, T_range: tuple[float, float] | list[float] | None = None) -> dict[str, float]:
		"""
		Fitted coefficients of a source, without the fixed ones.
		"""
		self._check_current()
		found = self._fitted(key, source.upper(), T_range)

		return {**found.parameters, "Tmin": found.T_min, "Tmax": found.T_max, "max_dev": found.max_dev}

	def get_results(self, key: str, source: str, T_range: tuple[float, float] | list[float] | None = None) -> FitResults:
		"""
		Fitted coefficients with their quality and uncertainties.
		"""
		self._check_current()
		return self._fitted(key, source.upper(), T_range)

	def print_results(self, key: str, source: str, T_range: tuple[float, float] | list[float] | None = None, filename: str | None = None) -> None:
		"""
		Print the results of a fit to stdout, and to a file if given.
		"""
		# the molecule above the fit, as print_data titles its table
		print_fit_results(self._molecule._title(), self.get_results(key, source, T_range), filename)

	def calc(self, key: str, source: str, T: float = T_REF, T_range: tuple[float, float] | list[float] | None = None) -> Result:
		"""
		Fitted value at T and its source, or None outside the range.
		"""
		self._check_current()
		found = self._fitted(key, source.upper(), T_range)

		# never extrapolate, as for the databank
		if not found.T_min <= T <= found.T_max:
			return None

		entry = self._source(key, found.source)
		return self._evaluate(key, entry, {**found.parameters, **found.fixed}, T), found.source

	def _fitted(self, key: str, source: str, T_range: tuple[float, float] | list[float] | None) -> FitResults:
		"""
		The fit of a source, cached by key, source and range.
		"""
		# a list works too: a tuple of floats for the cache
		if T_range is not None:
			if len(T_range) != 2:
				raise FitError(f"T_range must be (T_min, T_max), got {T_range!r}")
			T_range = (check_float("T_min", T_range[0]), check_float("T_max", T_range[1]))

		name = (key, source, T_range)

		if name not in self._cache:
			self._cache[name] = self._fit(key, source, T_range)

		return self._cache[name]

	def _fit(self, key: str, source: str, T_range: tuple[float, float] | None) -> FitResults:
		"""
		Fit of a source on the estimated curve.
		"""
		entry = self._source(key, source)
		equation = str(entry.equation)
		requested = T_range

		molweight = self._molecule.molweight
		T_c = self._molecule.get_best("T_c")

		# default range: max(T_m, 0.4 Tc) to 0.98 Tc
		if T_range is None:
			try:
				T_m = self._molecule.get_best("T_m")
			except ValueError:
				T_m = 0.0
			T_range = (max(T_m, 0.4 * T_c), 0.98 * T_c)

			# within the range of validity of the source, if given
			if isinstance(entry.bounds, tuple):
				known = {"Tc": T_c, "Tm": T_m or None}
				valid = table_range(known.get, entry.bounds)
				if valid is not None:
					T_range = (max(T_range[0], valid[0]), min(T_range[1], valid[1]))

		T_min, T_max = T_range
		if not 0 < T_min < T_max:
			raise FitError(f"Invalid range {T_range}")

		# the estimated curve; the notes of calc say why points are missing
		self._estimate.clear_notes()
		points: list[tuple[float, float, float]] = []
		methods: list[str] = []
		for T in np.linspace(T_min, T_max, N_POINTS):
			found = self._estimate.calc(key, float(T))
			if found is not None and positive(found[0]) is not None:
				points.append((float(T), found[0], 1.0))
				methods.append(found[1])

		if not points:
			notes = self._estimate.clear_notes()
			reason = f": {notes[0]}" if notes else ""
			if len(notes) > 1:
				reason += f" (and {len(notes) - 1} more notes)"
			raise FitError(f"No estimate of {key!r} between {T_min:.2f} and {T_max:.2f} K{reason}")

		# the range actually covered by the estimate
		T_min, T_max = points[0][0], points[-1][0]
		narrowed = requested is not None and (T_min > requested[0] or T_max < requested[1])

		# the table point, held by a large weight, if in the asked range
		row = self._molecule.data[key]
		T_row, y_row = row["T [K]"], row["Est Data"]
		inside = requested is None or (T_row is not None and requested[0] <= T_row <= requested[1])
		if inside and T_row is not None and y_row is not None and positive(y_row) is not None:
			points.append((T_row, y_row, PIN))
			T_min, T_max = min(T_min, T_row), max(T_max, T_row)

		if len(points) < len(entry.columns) + 2:
			raise FitError(f"Only {len(points)} estimated points of {key!r}: too few for {source}")

		# fit in the units of the source
		T = np.array([point[0] for point in points])
		y = np.array([to_source(key, point[1], entry.factor, molweight) for point in points])
		w = np.array([point[2] for point in points])

		# the constants that are not fitted, from the data table
		context: dict[str, Any] = {
			"columns": entry.columns,
			"fixed": FITTERS[equation].fixed,
			"Tc": T_c,
			"MW": molweight,
		}
		for name, row_key in (("Pc", "P_c"), ("Vc", "v_c"), ("omega", "omega")):
			if name in entry.columns:
				context[name] = self._molecule.get_best(row_key)

		# the warnings of the fitter, gathered into one below
		with warnings.catch_warnings(record=True) as caught:
			warnings.simplefilter("always")
			values = FITTERS[equation].fit(T, y, w, context)

		notes = []
		for item in caught:
			if issubclass(item.category, FitWarning):
				notes.append(str(item.message))
			else:
				warnings.warn_explicit(item.message, item.category, item.filename, item.lineno)
		converged = not any(note.startswith("no convergence") for note in notes)

		# fitted and fixed columns
		coefficients = dict(zip(entry.columns, (float(value) for value in values)))
		fixed_names = [entry.columns[i] for i in FITTERS[equation].fixed]
		parameters = {name: value for name, value in coefficients.items() if name not in fixed_names}
		fixed = {name: coefficients[name] for name in fixed_names}

		# columns left at exactly 0 are unused terms (REFPROP), not fitted
		unused = tuple(name for name, value in parameters.items() if value == 0.0)
		used = [name for name in parameters if name not in unused]

		# the parameters that move the curve count, for dof, AIC and BIC
		y_all = np.array([point[1] for point in points])
		y_fit = np.array([self._evaluate(key, entry, coefficients, T_i) for T_i, _, _ in points])
		jacobian = self._calc_jacobian(key, entry, coefficients, used, [point[0] for point in points]) / y_all[:, None]
		n_parameters = int(np.sum(np.any(jacobian != 0, axis=0)))
		statistics = calc_statistics(y_all, y_fit, n_parameters)

		# uncertainties from the relative residuals, linearised
		dof = len(points) - n_parameters
		found_errors, uncertainty = calc_uncertainties(jacobian, y_fit / y_all - 1, dof)
		errors: dict[str, float | None] = {name: None for name in parameters}
		errors.update(zip(used, found_errors))
		t_975 = float(student_t.ppf(0.975, dof)) if dof > 0 else math.nan
		intervals: dict[str, tuple[float, float] | None] = {}
		for name, value in parameters.items():
			error = errors[name]
			intervals[name] = None if error is None else (value - t_975 * error, value + t_975 * error)

		# one warning per fit: the results are cached
		max_dev = float(statistics["max_dev"] or 0.0)
		if max_dev > FIT_MAX_DEV:
			notes.append(f"largest deviation {max_dev:.1%}, above {FIT_MAX_DEV:.0%}")
		if narrowed:
			notes.append(f"range narrowed to {T_min:.2f}-{T_max:.2f} K, where the estimate has values")
		notes = list(dict.fromkeys(notes))
		if notes:
			warn(f"{source} fit of {key!r}: {'; '.join(notes)}", FitWarning)

		return FitResults(
			key=key,
			source=source,
			equation=equation,
			methods=tuple(dict.fromkeys(methods)),
			parameters=parameters,
			fixed=fixed,
			unused=unused,
			errors=errors,
			intervals=intervals,
			T_min=T_min,
			T_max=T_max,
			n_points=len(points),
			n_parameters=n_parameters,
			dof=dof,
			R2=statistics["R2"],
			adj_R2=statistics["adj_R2"],
			RMSE=float(statistics["RMSE"] or 0.0),
			MAE=float(statistics["MAE"] or 0.0),
			AAD=float(statistics["AAD"] or 0.0),
			max_dev=max_dev,
			AIC=statistics["AIC"],
			BIC=statistics["BIC"],
			converged=converged,
			notes=tuple(notes),
			uncertainty=uncertainty,
		)

	def _calc_jacobian(self, key: str, entry: Source, coefficients: dict[str, float], names: list[str], T: list[float]) -> np.ndarray:
		"""
		Derivatives of the fitted curve by its fitted columns.
		"""
		def curve(changed: dict[str, float]) -> np.ndarray:
			return np.array([self._evaluate(key, entry, {**coefficients, **changed}, T_i) for T_i in T])

		base = np.abs(curve({}))
		columns = []
		for name in names:
			value = coefficients[name]
			step = 1e-6 * abs(value) if value != 0 else 1e-8

			# a step that moves the curve by 1e-9 to 1e-2, relative
			column = np.full(len(T), math.nan)
			for _ in range(40):
				try:
					change = (curve({name: value + step}) - curve({name: value - step})) / 2
				except (ArithmeticError, ValueError):
					step /= 10
					continue
				effect = float(np.max(np.abs(change) / base))
				if not math.isfinite(effect) or effect > 1e-2:
					step /= 10
				elif effect < 1e-9:
					column = np.zeros(len(T))
					step *= 100
				else:
					column = change / step
					break

			columns.append(column)

		return np.column_stack(columns) if columns else np.zeros((len(T), 0))

	def _source(self, key: str, source: str) -> Source:
		"""
		Databank source of a property that can be fitted.
		"""
		check_key(key)
		if PROPERTIES[key].need == "scalar":
			raise FitError(f"{key!r} does not depend on temperature: it has no coefficients")

		where = get_sources(key)
		if not isinstance(where, list):
			raise FitError(f"{key!r} has no correlation in PROPERTIES")

		for entry in where:
			if entry.name != source:
				continue
			if entry.equation is None:
				raise FitError(f"{source} has a single value of {key!r} at {T_REF} K, not a correlation")
			if entry.equation not in FITTERS:
				raise FitError(f"{source} of {key!r} is not one correlation that can be fitted")
			return entry

		known = ", ".join(entry.name for entry in where if entry.equation in FITTERS)
		raise FitError(f"No {source} correlation for {key!r}. Known: {known}")

	def _check_current(self) -> None:
		"""
		Raise StaleError if the data changed since this Fit was made.
		"""
		self._molecule._check_estimate()
		if self._molecule._estimate is not self._estimate:
			raise StaleError("This Fit is out of date: the data changed. Use molecule.fit again")

	def _evaluate(self, key: str, entry: Source, coefficients: dict[str, float], T: float) -> float:
		"""
		Fitted correlation at T, in the unit of PROPERTIES.
		"""
		args = [coefficients[column] for column in entry.columns]
		value = call_equation(str(entry.equation), T, args)
		return from_source(key, value, entry.factor, self._molecule.molweight)


def calc_statistics(y: np.ndarray, y_fit: np.ndarray, n_parameters: int) -> dict[str, float | None]:
	"""
	Goodness of fit of y_fit to y, with n_parameters fitted.
	"""
	n = len(y)
	residuals = y_fit - y
	sse = float(residuals @ residuals)
	sst = float(((y - y.mean()) ** 2).sum())
	dof = n - n_parameters

	# R2 needs a spread in y, the adjusted one degrees of freedom
	R2 = 1 - sse / sst if sst > 0 else None
	adj_R2 = 1 - (1 - R2) * (n - 1) / dof if R2 is not None and dof > 0 else None

	# AIC and BIC for Gaussian errors, constants dropped; none if exact
	AIC = n * math.log(sse / n) + 2 * n_parameters if sse > 0 else None
	BIC = n * math.log(sse / n) + n_parameters * math.log(n) if sse > 0 else None

	return {
		"R2": R2,
		"adj_R2": adj_R2,
		"RMSE": math.sqrt(sse / n),
		"MAE": float(np.mean(np.abs(residuals))),
		"AAD": float(np.mean(np.abs(residuals / y))),
		"max_dev": float(np.max(np.abs(residuals / y))),
		"AIC": AIC,
		"BIC": BIC,
	}


def calc_uncertainties(jacobian: np.ndarray, residuals: np.ndarray, dof: int) -> tuple[list[float | None], str | None]:
	"""
	Standard errors of the parameters, and why some are missing.
	"""
	n_parameters = jacobian.shape[1]
	missing: list[float | None] = [None] * n_parameters

	# no spread left to estimate the error with
	if dof <= 0:
		return missing, f"no degrees of freedom ({dof})"
	if not np.all(np.isfinite(jacobian)):
		return missing, "Jacobian not finite"

	# columns that do not move the curve are not identifiable
	scale = np.linalg.norm(jacobian, axis=0)
	used = scale > 0
	if not np.any(used):
		return missing, "no parameter moves the curve"

	# scaled columns, then the singular values of what is left
	A = jacobian[:, used] / scale[used]
	_, s, Vt = np.linalg.svd(A, full_matrices=False)
	if s[-1] < SINGULAR * s[0]:
		return missing, "singular Jacobian: parameters not identifiable"

	# covariance s2 (J^T J)^-1, back to the unscaled columns
	s2 = float(residuals @ residuals) / dof
	covariance = (Vt.T / s**2) @ Vt * s2 / np.outer(scale[used], scale[used])
	errors = iter(np.sqrt(np.diag(covariance)))
	found: list[float | None] = [float(next(errors)) if is_used else None for is_used in used]

	reason = None if all(used) else "some parameters do not move the curve"
	return found, reason
