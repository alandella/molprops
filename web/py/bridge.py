"""
Run molprops in Pyodide, unchanged.

molprops and ugropy need two packages with no browser build:
- rdkit: replaced by a small `rdkit` module on top of RDKit.js, with only
  the calls they make
- pulp:  replaced by the exact set-cover search in setcover.py

Call install(RDKit) with the RDKit.js module before importing molprops.
"""

import json
import re
import sys
import types
from typing import ClassVar


def _module(name, **members):
	mod = types.ModuleType(name)
	mod.__dict__.update(members)
	sys.modules[name] = mod
	if "." in name:
		parent, child = name.rsplit(".", 1)
		setattr(sys.modules[parent], child, mod)
	return mod


# SMARTS

_LINKNODE = re.compile(r"^(?P<smarts>.*?)\s*\|LN:(?P<atom>\d+):(?P<low>\d+)\.(?P<high>\d+):[\d.]+\|$")


def _split_atoms(smarts):
	"""
	Split a linear SMARTS of bracket atoms into [atom, bond, atom, ...].
	"""
	parts, depth, start = [], 0, 0
	for i, char in enumerate(smarts):
		if char == "[":
			if depth == 0 and i > start:
				parts.append(smarts[start:i])
				start = i
			depth += 1
		elif char == "]":
			depth -= 1
			if depth == 0:
				parts.append(smarts[start:i + 1])
				start = i + 1
	if start != len(smarts):
		raise ValueError(f"Link node in an unsupported SMARTS: {smarts}")
	return parts


def install(R):
	"""
	Register the rdkit and pulp replacements. R is the RDKit.js module.
	"""

	class BondType:
		SINGLE, DOUBLE, TRIPLE, AROMATIC = "SINGLE", "DOUBLE", "TRIPLE", "AROMATIC"
		by_order: ClassVar[dict[int, str]] = {1: "SINGLE", 2: "DOUBLE", 3: "TRIPLE"}

	class Atom:
		def __init__(self, mol, idx):
			self._mol, self._idx = mol, idx

		def GetIdx(self):
			return self._idx

		def GetIsAromatic(self):
			return self._idx in self._mol._arom_atoms

		def SetIsAromatic(self, value):
			(self._mol._arom_atoms.add if value else self._mol._arom_atoms.discard)(self._idx)
			self._mol._dirty = True

		def GetAtomicNum(self):
			return self._mol._atom(self._idx, "z")

		def GetSymbol(self):
			return SYMBOLS[self.GetAtomicNum()]

		def GetFormalCharge(self):
			return self._mol._atom(self._idx, "chg")

		def GetIsotope(self):
			# 0 as in RDKit where none is given
			return self._mol._doc["molecules"][0]["atoms"][self._idx].get("isotope", 0)

		def GetTotalNumHs(self):
			return self._mol._atom(self._idx, "impHs")

	class Bond:
		def __init__(self, mol, idx):
			self._mol, self._idx = mol, idx

		def GetBondType(self):
			if self._idx in self._mol._arom_bonds:
				return BondType.AROMATIC
			return BondType.by_order[self._mol._orders[self._idx]]

		def SetBondType(self, value):
			if value == BondType.AROMATIC:
				self._mol._arom_bonds.add(self._idx)
			else:
				self._mol._arom_bonds.discard(self._idx)
				self._mol._orders[self._idx] = {"SINGLE": 1, "DOUBLE": 2, "TRIPLE": 3}[value]
			self._mol._dirty = True

	class RingInfo:
		def __init__(self, rings):
			self._rings = rings

		def AtomRings(self):
			return self._rings

	class Mol:
		"""
		A sanitized molecule: RDKit.js object plus the parts ugropy edits.
		"""

		def __init__(self, source):
			if isinstance(source, Mol):
				self._js = source._js
				self._doc = source._doc
				self._orders = list(source._orders)
				self._arom_atoms = set(source._arom_atoms)
				self._arom_bonds = set(source._arom_bonds)
				self._edited, self._dirty = None, source._edited is not None or source._dirty
				return

			self._js = source
			self._doc = json.loads(source.get_json())
			body = self._doc["molecules"][0]
			extension = self._extension(body)
			order = self._doc["defaults"]["bond"]["bo"]
			self._orders = [bond.get("bo", order) for bond in body.get("bonds", [])]
			self._arom_atoms = set(extension.get("aromaticAtoms", []))
			self._arom_bonds = set(extension.get("aromaticBonds", []))
			self._edited, self._dirty = None, False

		@staticmethod
		def _extension(body):
			return next(e for e in body["extensions"] if e["name"] == "rdkitRepresentation")

		def _atom(self, idx, field):
			body = self._doc["molecules"][0]
			return body["atoms"][idx].get(field, self._doc["defaults"]["atom"][field])

		def _query_target(self):
			"""
			RDKit.js object with the current aromaticity, not re-perceived.
			"""
			if self._dirty:
				doc = json.loads(json.dumps(self._doc))
				body = doc["molecules"][0]
				for bond, order in zip(body.get("bonds", []), self._orders):
					bond["bo"] = order
				extension = self._extension(body)
				extension["aromaticAtoms"] = sorted(self._arom_atoms)
				extension["aromaticBonds"] = sorted(self._arom_bonds)
				self._edited = R.get_mol(json.dumps(doc), '{"sanitize":false}')
				if not hasattr(self._edited, "get_json"):
					raise RuntimeError("RDKit.js rejected the edited molecule")
				self._dirty = False
			return self._js if self._edited is None else self._edited

		def GetNumAtoms(self):
			return len(self._doc["molecules"][0]["atoms"])

		def GetAtomWithIdx(self, idx):
			return Atom(self, idx)

		def GetAtoms(self):
			return [Atom(self, i) for i in range(self.GetNumAtoms())]

		def GetBondBetweenAtoms(self, a, b):
			for i, bond in enumerate(self._doc["molecules"][0].get("bonds", [])):
				if set(bond["atoms"]) == {a, b}:
					return Bond(self, i)
			return None

		def GetRingInfo(self):
			extension = self._extension(self._doc["molecules"][0])
			return RingInfo(tuple(tuple(ring) for ring in extension.get("atomRings", [])))

		def GetSubstructMatches(self, query):
			target, found, seen = self._query_target(), [], set()
			for js in query._queries:
				matches = json.loads(target.get_substruct_matches(js))
				for match in matches if isinstance(matches, list) else []:
					atoms = tuple(match["atoms"])
					if frozenset(atoms) not in seen:
						seen.add(frozenset(atoms))
						found.append(atoms)
			return tuple(found)

		def HasSubstructMatch(self, query):
			return bool(self.GetSubstructMatches(query))

		def descriptors(self):
			return json.loads(self._js.get_descriptors())

	class Query(Mol):
		"""
		One or more SMARTS patterns.
		"""

		def __init__(self, patterns):
			self._queries = []
			for pattern in patterns:
				js = R.get_qmol(pattern)
				if not hasattr(js, "get_smarts"):
					raise ValueError(f"Invalid SMARTS {pattern!r}")
				self._queries.append(js)

	def MolFromSmarts(smarts):
		found = _LINKNODE.match(smarts)
		if not found:
			return Query([smarts])
		parts = _split_atoms(found["smarts"])
		atoms = [i for i, part in enumerate(parts) if part.startswith("[")]
		at = atoms[int(found["atom"])]
		low, high = int(found["low"]), int(found["high"])
		return Query(
			"".join(parts[:at]) + "-".join([parts[at]] * n) + "".join(parts[at + 1:])
			for n in range(low, high + 1)
		)

	class Log:
		messages = ""

	class CaptureErrorLog:
		def __enter__(self):
			self._js, self._log = R.set_log_capture("rdApp.*"), Log()
			return self._log

		def __exit__(self, *exc):
			if hasattr(self._js, "get_buffer"):
				self._log.messages = self._js.get_buffer()
				self._js.delete()

	class BlockLogs:
		"""
		RDKit.js prints its messages only where they are captured.
		"""

		def __enter__(self):
			return self

		def __exit__(self, *exc):
			return None

	def MolFromSmiles(smiles):
		if not smiles.strip():
			return None
		js = R.get_mol(smiles)
		# JavaScript null is not Python's None
		return Mol(js) if hasattr(js, "get_json") else None

	def Kekulize(mol, clearAromaticFlags=False):
		# the JSON already holds the Kekule bond orders under the aromatic flags
		mol._arom_bonds.clear()
		if clearAromaticFlags:
			mol._arom_atoms.clear()
		mol._dirty = True

	class WithHs:
		def __init__(self, mol):
			self._mol = mol

		def GetNumAtoms(self):
			mol = self._mol
			return mol.GetNumAtoms() + sum(atom.GetTotalNumHs() for atom in mol.GetAtoms())

	def GetFormalCharge(mol):
		mol = mol._mol if isinstance(mol, WithHs) else mol
		return sum(atom.GetFormalCharge() for atom in mol.GetAtoms())

	def CalcMolFormula(mol):
		counts = {}
		for atom in mol.GetAtoms():
			counts[atom.GetSymbol()] = counts.get(atom.GetSymbol(), 0) + 1
			if atom.GetTotalNumHs():
				counts["H"] = counts.get("H", 0) + atom.GetTotalNumHs()
		first = ["C", "H"] if "C" in counts else []
		order = [e for e in first if e in counts] + sorted(e for e in counts if e not in first)
		text = "".join(e + (str(counts[e]) if counts[e] > 1 else "") for e in order)
		charge = GetFormalCharge(mol)
		if charge:
			text += ("+" if charge > 0 else "-") + (str(abs(charge)) if abs(charge) > 1 else "")
		return text

	def MolToSmiles(mol):
		return mol._js.get_smiles()

	def MolToInchi(mol):
		return mol._js.get_inchi()

	def MolToInchiKey(mol):
		return R.get_inchikey_for_inchi(mol._js.get_inchi())

	def unavailable(*args, **kwargs):
		raise NotImplementedError("Not available in the browser build")

	_module("rdkit", __version__=R.version()).__path__ = []
	_module("rdkit.rdBase", CaptureErrorLog=CaptureErrorLog, BlockLogs=BlockLogs)
	_module(
		"rdkit.Chem", Mol=Mol, MolFromSmiles=MolFromSmiles, MolFromSmarts=MolFromSmarts, Kekulize=Kekulize,
		AddHs=WithHs, GetFormalCharge=GetFormalCharge, MolToInchi=MolToInchi, MolToInchiKey=MolToInchiKey,
		MolFromInchi=unavailable, MolToSmiles=MolToSmiles, CanonSmiles=lambda smiles: MolToSmiles(MolFromSmiles(smiles)),
	).__path__ = []
	# thermo.functional_groups imports it and does not use it
	_module("rdkit.Chem.AllChem")
	_module("rdkit.Chem.rdchem", Mol=Mol, BondType=BondType)
	_module("rdkit.Chem.rdMolEnumerator", Enumerate=lambda query: query)
	_module("rdkit.Chem.Descriptors", MolWt=lambda mol: mol.descriptors()["amw"])
	_module(
		"rdkit.Chem.rdMolDescriptors", CalcMolFormula=CalcMolFormula,
		CalcNumAliphaticRings=lambda mol: int(mol.descriptors()["NumAliphaticRings"]),
	)
	_module("rdkit.Chem.Draw", MolToImage=unavailable).__path__ = []
	_module("rdkit.Chem.Draw.rdMolDraw2D")

	from chemicals.elements import periodic_table
	SYMBOLS = {element.number: element.symbol for element in periodic_table}

	_module("pulp")
	from setcover import solve_one_problem
	from ugropy.core.ilp_solvers.default_solver import DefaultSolver
	DefaultSolver.solve_one_problem = solve_one_problem  # pyright: ignore[reportAttributeAccessIssue]

