__all__ = [
	"Groups",
	"read_value",
]

import math
from typing import Any

from ugropy import abdulelah_gani, joback

from .utils import Results


class Groups:
	"""
	Joback and Abdulelah-Gani groups of a molecule; None where a method has none.
	"""

	def __init__(self, mol: Any) -> None:
		self._mol = mol
		self._joback_tnb: tuple[float, Any] | None = None

		# Abdulelah-Gani
		ag: Any = abdulelah_gani.get_groups(mol, "mol")
		self.gani: Any = ag if ag.primary.subgroups else None

		# Joback
		jb: Any = joback.get_groups(mol, "mol")
		self.joback: Any = jb if jb.subgroups else None

	def get_joback_tnb(self, T_nb: float) -> Any:
		"""
		Joback groups with a measured T_nb, built again only for a new one.
		"""
		if self._joback_tnb is None or self._joback_tnb[0] != T_nb:
			groups = joback.get_groups(self._mol, "mol", normal_boiling_point=T_nb)
			self._joback_tnb = (T_nb, groups)

		return self._joback_tnb[1]

	def get_counts(self) -> dict[str, dict[str, int] | None]:
		"""
		Number of each group, by method; Abdulelah-Gani's of the first order only.
		"""
		return {
			"ABDULELAH_GANI": None if self.gani is None else dict(self.gani.primary.subgroups),
			"JOBACK": None if self.joback is None else dict(self.joback.subgroups),
		}

	def find(self, wanted: tuple[str, str, str]) -> Results:
		"""
		Values of Abdulelah-Gani and of Joback: (name in the first, name in the second, unit).
		"""
		gani, joback, unit = wanted

		value = read_value(self.gani, gani, unit)
		if value is not None:
			yield value, "ABDULELAH_GANI"

		value = read_value(self.joback, joback, unit)
		if value is not None:
			yield value, "JOBACK"


def read_value(groups: Any, name: str, unit: str) -> float | None:
	"""
	A value of ugropy, a pint quantity, in the given unit; None if missing.
	"""
	found = getattr(groups, name) if groups is not None else None
	if found is None:
		return None

	value = float(found.to(unit).magnitude)
	return value if math.isfinite(value) else None
