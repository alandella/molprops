__all__ = [
	"Molecule",
]

import re
from pathlib import Path
from typing import Any, Literal, overload

from chemicals.elements import similarity_variable, simple_formula_parser
from chemicals.identifiers import search_chemical
from rdkit import Chem, rdBase
from rdkit.Chem import Descriptors, rdMolDescriptors
from rdkit.Chem.Draw import MolToImage  # pyright: ignore[reportMissingImports]
from thermo.functional_groups import identify_functional_groups

from .constants import CONSISTENCY, FAMILIES, PHASES, REFINED, STANDARD_STATE, T_REF
from .databank import find_data, find_sources
from .errors import DataWarning, DatabankWarning, EstimateWarning, InputError, NoValueError, warn
from .estimate import Estimate
from .fitting import Fit
from .properties import PROPERTIES, check_key, get_sources
from .report import export_table, print_table
from .utils import Result, check_float, check_temperature, init_data


class Molecule:
	"""
	A class to represent a molecule and store its properties.
	"""

	def __init__(self, name: str | None = None):
		self.name = name
		self.cas: str | None = None
		self._data: dict[str, dict[str, Any]] = init_data()
		self._mol: Chem.Mol | None = None
		self._smiles: str | None = None
		self._estimate: Estimate | None = None
		self._estimate_inputs: list[Any] = []
		self._fit: Fit | None = None
		self._dbdata: set[str] = set()
		self._estimated: set[str] = set()
		self._estimating: bool = False
		self._writing: bool = False

	def __str__(self) -> str:
		"""
		Descriptors: label, formula and molar mass.
		"""
		return f"{self.label} ({self.formula}, MW={self.molweight:.3f} g/mol, SMILES: {self.smiles})"

	@property
	def mol(self) -> Chem.Mol:
		"""
		RDKit molecule, available after from_smiles.
		"""
		if self._mol is None:
			raise NoValueError("No structure defined: call from_smiles first")
		return self._mol

	@property
	def smiles(self) -> str:
		"""
		SMILES string, available after from_smiles.
		"""
		if self._smiles is None:
			raise NoValueError("No structure defined: call from_smiles first")
		return self._smiles

	@property
	def label(self) -> str:
		"""
		Label the molecule with a name if given, else using SMILES.
		"""
		return self.name or self.smiles

	@property
	def formula(self) -> str:
		"""
		Calculate the molecular formula.
		"""
		return rdMolDescriptors.CalcMolFormula(self.mol)

	@property
	def inchi(self) -> str:
		"""
		Calculate the InChI string.
		"""
		# RDKit's own messages, e.g. for charges, stay off the console
		with rdBase.BlockLogs():
			return Chem.MolToInchi(self.mol)

	@property
	def inchikey(self) -> str:
		"""
		Calculate the InChIKey string for databank lookup.
		"""
		# RDKit's own messages, e.g. for charges, stay off the console
		with rdBase.BlockLogs():
			return Chem.MolToInchiKey(self.mol)

	@property
	def molweight(self) -> float:
		"""
		Calculate the average molar mass, g/mol.
		"""
		return Descriptors.MolWt(self.mol)  # pyright: ignore[reportAttributeAccessIssue]

	@property
	def similarity_variable(self) -> float:
		"""
		Calculate the atoms per gram of compound, mol/g.
		"""
		atoms = {element: int(count) for element, count in simple_formula_parser(self.formula).items()}
		return float(similarity_variable(atoms, self.molweight))

	@property
	def cyclic_aliphatic(self) -> bool:
		"""
		Check for at least one non-aromatic ring.
		"""
		return rdMolDescriptors.CalcNumAliphaticRings(self.mol) > 0

	@property
	def monatomic(self) -> bool:
		"""
		Check for one neutral atom without hydrogens.
		"""
		if self.mol.GetNumAtoms() != 1:
			return False
		atom = self.mol.GetAtomWithIdx(0)
		return atom.GetTotalNumHs() == 0 and atom.GetFormalCharge() == 0

	@property
	def diatomic(self) -> bool:
		"""
		Check for two atoms, hydrogens included, and no net charge.
		"""
		mol = Chem.AddHs(self.mol)
		return mol.GetNumAtoms() == 2 and Chem.GetFormalCharge(mol) == 0

	@property
	def chemical_type(self) -> str | None:
		"""
		Chemical type for Sastri-Rao: "acid", "alcohol" or None.
		"""
		if self.mol.HasSubstructMatch(Chem.MolFromSmarts("[CX3](=O)[OX2H1]")):
			return "acid"
		if self.mol.HasSubstructMatch(Chem.MolFromSmarts("[CX4][OX2H1]")):
			return "alcohol"
		return None

	@property
	def functional_groups(self) -> list[str]:
		"""
		Families of the molecule, e.g. "ketone", in alphabetical order; they do not change the estimates.
		"""
		found = {str(name) for name in identify_functional_groups(self.mol)} - {*FAMILIES, "polyol"}
		for name, smarts in FAMILIES.items():
			matches = self.mol.GetSubstructMatches(Chem.MolFromSmarts(smarts))
			if matches:
				found.add(name)
			if name == "alcohol" and len(matches) > 1:
				found.add("polyol")

		# thermo finds nothing against an alkane in H2
		if "hydrocarbon" not in found:
			found.discard("alkane")

		return sorted(found)

	@property
	def data(self) -> dict[str, dict[str, Any]]:
		"""
		The data table, with its estimates up to date.
		"""
		# a direct edit is seen here: the estimates follow it
		self._check_estimate()
		return self._data

	@property
	def estimate(self) -> Estimate:
		"""
		Estimation methods, built on first use.
		"""
		self._check_estimate()

		if self._estimate is None:
			self._estimate = Estimate(self)
			self._estimate_inputs = self._inputs()

		return self._estimate

	@property
	def fit(self) -> Fit:
		"""
		Databank correlations fitted to the estimates.
		"""
		# drops the fit with the estimate if the data changed
		self._check_estimate()

		# the fit follows the estimates of the table
		if all(row["Est Data"] is None for row in self._data.values()):
			raise NoValueError('No estimates to fit: use add_estimate("all") first')

		if self._fit is None:
			self._fit = Fit(self)

		return self._fit

	def from_smiles(self, smiles: str) -> None:
		"""
		Build a Molecule from a SMILES string.
		"""
		# RDKit's reason, if any, goes into the error
		with rdBase.CaptureErrorLog() as log:
			mol = Chem.MolFromSmiles(smiles)

		# an empty SMILES gives a molecule without atoms
		if mol is None or mol.GetNumAtoms() == 0:
			lines = log.messages.strip().splitlines()
			reason = f": {lines[0].split('] ', 1)[-1]}" if lines else ""
			raise InputError(f"Invalid SMILES {smiles!r}{reason}")

		# a wildcard atom has no element, mass or groups
		if any(atom.GetAtomicNum() == 0 for atom in mol.GetAtoms()):
			raise InputError(f"Invalid SMILES {smiles!r}: a wildcard atom '*' is not a molecule")

		# assign
		self._mol = mol
		self._smiles = smiles

		# the data of a previous molecule do not apply to this one
		self.cas = None
		self._data = init_data()
		self._estimate = None
		self._fit = None
		self._dbdata = set()
		self._estimated = set()
		self._estimate_inputs = []

	def add_data(self, data: dict[str, Any]) -> None:
		"""
		Store experimental values in the Data column.
		"""
		# no data: nothing changes, the estimates included
		if not data:
			return

		checked: dict[str, tuple[float | None, float]] = {}

		for key, value in data.items():
			check_key(key)

			if PROPERTIES[key].need == "scalar":
				if isinstance(value, (tuple, list)):
					raise InputError(f"{key} is a scalar: give a number, got {value!r}")
				T_0 = T_REF if key in STANDARD_STATE else None
				check = check_temperature if PROPERTIES[key].unit == "K" else check_float
				checked[key] = (T_0, check(key, value))

			else:
				if not isinstance(value, (tuple, list)) or len(value) != 2:
					raise InputError(f"{key} depends on T: give (T [K], value), got {value!r}")
				T, y = value
				checked[key] = (
					check_temperature(f"{key} temperature", T),
					check_float(f"{key} value", y),
				)

		# store only after every entry passed, so a bad dict changes nothing
		self._writing = True
		try:
			previous = {key: self._data[key]["T [K]"] for key in checked}
			for key, (T, value) in checked.items():
				self._data[key]["T [K]"] = T
				self._data[key]["Data"] = value
			self._clear_estimate()

			# lookups after storing: the order of the dict does not matter
			moved = [key for key in checked if self._data[key]["T [K]"] != previous[key]]

			# a new T_nb or T_c moves the phase boundary of every phase row
			if "T_nb" in checked or "T_c" in checked:
				moved += [key for key in PHASES if key not in moved]

			self._update_dbdata(moved)
		finally:
			self._writing = False

		# the estimates follow the new data
		self._estimate_again()
		self._check_consistency(list(data))

	def set_temperature(self, T: float) -> None:
		"""
		Set the T of every temperature-dependent row without Data.
		"""
		# checked first, so a bad value changes nothing
		T = check_temperature("temperature", T)

		# a measured value stays at its own T
		for key, row in self._data.items():
			if PROPERTIES[key].need == "point" and row["Data"] is None:
				row["T [K]"] = T

		# the databank values and the estimates follow
		self._check_estimate()

	def add_dbdata(self, key: str, method: str | None = None) -> None:
		"""
		Fill DB Data and DB Source columns from the `chemicals` databank.
		"""
		check_key(key, allow_all=True)

		# a method is a source of one property
		if key == "all" and method is not None:
			raise InputError(f"A method applies to one property: use add_dbdata(key, {method!r})")

		# lookup with autoload
		try:
			metadata: Any = search_chemical("InChIKey=" + self.inchikey, autoload=True)
		except ValueError:
			raise NoValueError(f"{self.label} not found in the databank") from None

		# get CAS number
		cas: str = metadata.CASs
		self.cas = cas

		# method names are upper case, as in DB Source
		if method is not None:
			method = method.upper()

		names = list(PROPERTIES) if key == "all" else [key]
		self._writing = True
		try:
			for name in names:
				row = self._data[name]
				need = PROPERTIES[name].need

				# points at the temperature of the data, if any
				T = T_REF if row["T [K]"] is None else row["T [K]"]
				at = f" at {T:.2f} K" if need == "point" else ""
				found = self._find_data(name, T, method)

				if method is not None and found is not None and found[1] != method:
					sources = ", ".join(self._find_sources(name))
					warn(f"No {method} value for {name!r}{at}: using {found[1]}. Sources: {sources}", DatabankWarning)

				if found is None:
					if key == "all":
						continue
					if get_sources(name) is None:
						raise NoValueError(f"No databank data for {name!r} in `chemicals`")
					raise NoValueError(f"No databank value for {name!r}{at}")

				row["DB Data"], row["DB Source"] = found
		finally:
			self._writing = False

		# these rows follow the databank, also at later T
		self._dbdata.update(names)

		# the estimates follow the new data
		self._estimate_again()
		self._check_consistency(list(PROPERTIES) if key == "all" else [key])

	def add_estimate(self, key: str) -> None:
		"""
		Fill the Est Data and Est Method columns.
		"""
		check_key(key, allow_all=True)
		keys = list(PROPERTIES) if key == "all" else [key]
		self._run_estimate(keys)

		# these rows are estimated again after every change
		self._estimated.update(keys)

	def get_data(self, key: str) -> dict[str, Any]:
		"""
		Return copy of any property, or of the whole table with "all".
		"""
		self._check_estimate()

		if key == "all":
			return {name: row.copy() for name, row in self._data.items()}

		check_key(key)
		return self._data[key].copy()

	@overload
	def get_best(self, key: str, estimated: Literal[True] = True) -> float: ...

	@overload
	def get_best(self, key: str, estimated: Literal[False]) -> float | None: ...

	def get_best(self, key: str, estimated: bool = True) -> float | None:
		"""
		Best value of a property, raising if there is none.
		"""
		check_key(key)
		self._check_estimate()
		row = self._data[key]

		# measured values only
		if not estimated:
			return next((row[column] for column in ("Data", "DB Data") if row[column] is not None), None)

		# same method with more information (REFINED)
		columns = ["Data", "DB Data", "Est Data"]
		if row["Est Method"] in REFINED.get(row["DB Source"], ()):
			columns = ["Data", "Est Data", "DB Data"]

		value = next((row[column] for column in columns if row[column] is not None), None)
		if value is None:
			raise NoValueError(f"{key} has no value in Data, DB Data or Est Data")

		return value

	def check_phase(self, key: str, T: float) -> bool:
		"""
		True if the phase of a row exists at T and 1 atm.
		"""
		phase = PHASES.get(key)
		if phase is None:
			return True

		# saturation only below the critical point
		if phase == "saturation":
			return T < self.get_best("T_c")

		# without T_nb, only above T_c is the phase known: a gas
		try:
			T_nb = self.get_best("T_nb")
		except NoValueError:
			if T < self.get_best("T_c"):
				raise
			return phase == "vapour"

		# at 1 atm: liquid below T_nb, vapour from T_nb up (T_nb < T_c)
		return T < T_nb if phase == "liquid" else T >= T_nb

	def print_data(self, filename: str | None = None) -> None:
		"""
		Print the data table as a stdout table or file.
		"""
		self._check_estimate()

		values = ("Data", "DB Data", "Est Data")
		if all(row[column] is None for row in self._data.values() for column in values):
			print("No data: use add_data, add_dbdata or add_estimate.")
			return

		print_table(self._title(), self._data, filename)

	def export(self, filetype: str, filename: str | None = None) -> Path:
		"""
		Write the data table to a CSV or JSON file; return its path.
		"""
		self._check_estimate()

		# who the table is about, in the JSON file
		header = {
			"name": self.name,
			"label": self.label,
			"smiles": self.smiles,
			"formula": self.formula,
			"molweight": self.molweight,
			"inchi": self.inchi,
			"inchikey": self.inchikey,
			"cas": self.cas,
			"functional_groups": self.functional_groups,
			"chemical_type": self.chemical_type,
			"groups": self.estimate.groups,
		}

		# the name may hold characters Windows forbids, e.g. ":"
		default = re.sub(r'[<>:"/\\|?*]', "_", self.name or "molecule")

		return export_table(header, self._data, filetype, filename or default)

	def draw_structure(self, path: str | None = None, size: tuple[int, int] = (300, 300)):
		"""
		Draw the 2D structure; save it as PNG if a path is given.
		"""
		img = MolToImage(self.mol, size=size, legend=self.label)

		if path is not None:
			img.save(path)

		return img

	def _title(self) -> str:
		"""
		The label and the CAS number, above what is printed.
		"""
		return self.label if self.cas is None else f"{self.label} (CAS {self.cas})"

	def _update_dbdata(self, keys: list[str]) -> None:
		"""
		Look DB Data up again at the row T, with the phase rule.
		"""
		if self.cas is None:
			return

		for key in keys:
			row = self._data[key]
			T, source = row["T [K]"], row["DB Source"]

			# only the rows asked of the databank, also if now empty
			if T is None or key not in self._dbdata:
				continue

			# the same source first, if it covers T
			found = self._find_data(key, T, source)

			# a source without a value at T; no phase is no warning
			if source is not None and (found is None or found[1] != source) and self._check_dbphase(key, T):
				using = "no databank value" if found is None else f"using {found[1]}"
				warn(f"No {source} value for {key!r} at {T:.2f} K: {using}", DatabankWarning)

			row["DB Data"], row["DB Source"] = found if found is not None else (None, None)

	def _find_data(self, key: str, T: float, method: str | None) -> Result:
		"""
		Databank value and source of a property at T, or None.
		"""
		if self.cas is None or not self._check_dbphase(key, T):
			return None

		return find_data(self.cas, key, T, self.molweight, method)

	def _check_dbphase(self, key: str, T: float) -> bool:
		"""
		Phase rule for DB Data: False only where the phase is absent.
		"""
		# unknown without T_c or T_nb: the databank value is kept
		try:
			return self.check_phase(key, T)
		except NoValueError:
			return True

	def _find_sources(self, key: str) -> list[str]:
		"""
		Databank sources of a property, in their default order.
		"""
		if self.cas is None:
			return []
		return find_sources(self.cas, key)

	def _check_consistency(self, keys: list[str]) -> None:
		"""
		Warn once if measured values of the given keys contradict.
		"""
		found = []
		for low, high in CONSISTENCY:
			if low not in keys and high not in keys:
				continue
			# values at different T are not comparable
			if self._data[low]["T [K]"] != self._data[high]["T [K]"]:
				continue
			a = self.get_best(low, estimated=False)
			b = self.get_best(high, estimated=False)
			if a is not None and b is not None and a >= b:
				found.append(f"{low} = {a:.6g} at or above {high} = {b:.6g} {PROPERTIES[low].unit}")

		if found:
			warn(f"Inconsistent data of {self.label}: {'; '.join(found)}", DataWarning)

	def _check_estimate(self) -> None:
		"""
		Estimate again if the data is edited or changed.
		"""
		# not while add_estimate writes the table, nor without a change
		if self._estimating or self._inputs() == self._estimate_inputs:
			return

		# within add_data or add_dbdata: estimated again at their end
		if self._writing:
			self._clear_estimate()
			return

		# a direct edit: databank values follow a new T, as in add_data
		moved: list[str] = []
		old = self._estimate_inputs
		if len(old) == len(self._data) + 1 and old[0] == self._smiles:
			for (key, row), (T, value, db_value) in zip(self._data.items(), old[1:]):
				if row["T [K]"] != T:
					moved.append(key)
				# a new T_nb or T_c moves the phase boundary of every phase row
				if key in ("T_c", "T_nb") and (row["Data"], row["DB Data"]) != (value, db_value):
					moved += [name for name in PHASES if name not in moved]

		self._writing = True
		try:
			self._clear_estimate()
			self._update_dbdata(moved)
		finally:
			self._writing = False
		self._estimate_again()

	def _estimate_again(self) -> None:
		"""
		Estimate again the rows asked of add_estimate, or drop all.
		"""
		self._clear_estimate()

		# the data these estimates follow, recorded first: no loop
		self._estimate_inputs = self._inputs()
		if not self._estimated:
			return

		# in table order; a failure drops them, with the reason
		try:
			self._run_estimate([key for key in PROPERTIES if key in self._estimated])
		except ValueError as error:
			self._clear_estimate()
			warn(f"Estimates of {self.label} dropped: {error}", EstimateWarning)

	def _run_estimate(self, keys: list[str]) -> None:
		"""
		Fill Est Data and Est Method of the given rows.
		"""
		estimate = self.estimate

		# new Est Data, new table points: a new Fit
		self._fit = None

		# the estimate reads the table while it writes it
		self._estimating = True
		try:
			estimate.add_estimate(keys)
		finally:
			self._estimating = False

	def _clear_estimate(self) -> None:
		"""
		Drop the estimates when they no longer match the data.
		"""
		self._estimate = None
		self._fit = None
		for row in self._data.values():
			row["Est Data"] = row["Est Method"] = None

	def _inputs(self) -> list[Any]:
		"""
		Estimates dependence on the current data, for _check_estimate.
		"""
		return [self._smiles] + [
			(row["T [K]"], row["Data"], row["DB Data"]) for row in self._data.values()
		]
