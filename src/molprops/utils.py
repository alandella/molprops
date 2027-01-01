__all__ = [
	"Result",
	"Results",
	"calc_mass_density",
	"calc_molar_volume",
	"check_float",
	"check_temperature",
	"find_lnphi",
	"find_vapour_volume",
	"fit_rackett",
	"init_data",
	"invert_volume",
	"positive",
]

import math
from typing import Any, Iterator

from .constants import R_GAS, STANDARD_STATE, T_REF
from .equations import Peng_Robinson_lnphi, Peng_Robinson_volume, Rackett_parameter
from .errors import InputError
from .properties import PROPERTIES

# a value with its method or source, or None
type Result = tuple[float, str] | None

# the values of the methods of a property, in order of preference
type Results = Iterator[tuple[float, str]]


def check_float(label: str, value: Any) -> float:
	"""
	Convert to float, rejecting booleans and non-finite values.
	"""
	# True and False would pass as 1.0 and 0.0
	if isinstance(value, bool):
		raise InputError(f"{label} must be a number, got {value!r}")

	try:
		number = float(value)
	except (TypeError, ValueError):
		raise InputError(f"{label} must be a number, got {value!r}") from None

	if not math.isfinite(number):
		raise InputError(f"{label} must be a finite number, got {value!r}")

	return number


def check_temperature(label: str, value: Any) -> float:
	"""
	Convert to float, rejecting a temperature not above 0 K.
	"""
	T = check_float(label, value)
	if T <= 0:
		raise InputError(f"{label} must be above 0 K, got {value!r}")
	return T


def positive(value: Any) -> float | None:
	"""
	The value as a float if finite and positive, else None.
	"""
	# a correlation out of its domain can give a complex number
	if isinstance(value, complex):
		return None

	number = float(value)
	return number if math.isfinite(number) and number > 0 else None


def init_data() -> dict[str, dict[str, Any]]:
	"""
	Data table with one empty row per property of PROPERTIES.
	"""
	# point rows at T_REF until data set their T; standard state always
	return {
		key: {
			"T [K]": T_REF if key in STANDARD_STATE or prop.need == "point" else None,
			"Data": None,
			"DB Data": None,
			"Est Data": None,
			"Unit": prop.unit,
			"DB Source": None,
			"Est Method": None,
		}
		for key, prop in PROPERTIES.items()
	}


def calc_mass_density(molar_volume: float, molweight: float) -> float:
	"""
	Mass density, kg/m3, from a molar volume.
	"""
	return molweight / 1000 / molar_volume


def calc_molar_volume(mass_density: float, molweight: float) -> float:
	"""
	Molar volume, m3/mol, from a mass density.
	"""
	return molweight / 1000 / mass_density


def invert_volume(result: Result, molweight: float) -> Result:
	"""
	Mass density from a molar volume estimate, or None.
	"""
	if result is None or result[0] <= 0:
		return None

	# from m3/mol to kg/m3
	return calc_mass_density(result[0], molweight), "INVERSE_V"


def find_vapour_volume(T: float, P: float, T_c: float, P_c: float, omega: float) -> Result:
	"""
	Peng-Robinson vapour root at (T, P), else the perfect gas.
	"""
	value = positive(Peng_Robinson_volume(T, P, T_c, P_c, omega))
	if value is not None:
		return value, "PENG_ROBINSON"

	# only a liquid root: the perfect gas
	return R_GAS * T / P, "PERFECT_GAS"


def find_lnphi(T: float, P: float, phase: str, T_c: float, P_c: float, omega: float) -> Result:
	"""
	Peng-Robinson ln phi of the root "l" or "g" at (T, P), or None.
	"""
	value = Peng_Robinson_lnphi(T, P, phase, T_c, P_c, omega)

	# above T_c the only root is the gas, also where thermo calls it "l"
	if T >= T_c:
		if phase == "l":
			return None
		if math.isnan(value):
			value = Peng_Robinson_lnphi(T, P, "l", T_c, P_c, omega)

	# may be negative or zero: only finite
	return (value, "PENG_ROBINSON") if math.isfinite(value) else None


def fit_rackett(data: dict[str, dict[str, Any]], molweight: float, T_c: float, P_c: float) -> float | None:
	"""
	Rackett parameter Z_RA through a measured point of the table, or None.
	"""
	# measured points as molar volumes: any Data before DB Data
	for column in ("Data", "DB Data"):
		for key in ("v_ls", "rho_ls", "rho_l"):
			row = data[key]
			value, T_0 = row[column], row["T [K]"]
			if value is None or T_0 is None or not 0 < T_0 < T_c:
				continue
			v_0 = value if key == "v_ls" else calc_molar_volume(value, molweight)

			return Rackett_parameter(T_0, v_0, T_c, P_c)

	return None
