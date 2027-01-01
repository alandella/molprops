__all__ = [
	"call_equation",
	"find_constant",
	"find_data",
	"find_sources",
	"from_chemicals",
	"from_source",
	"table_range",
	"table_value",
	"to_source",
	"zabransky_value",
]

import math
import re
from typing import Any

import chemicals

from . import equations
from .constants import T_C_MIN, T_REF
from .properties import PROPERTIES, Source, get_sources
from .utils import Result, calc_mass_density, calc_molar_volume


def find_data(
	cas: str, key: str, T: float, molweight: float, method: str | None = None
) -> Result:
	"""
	Databank value of property and source at T; None if absent.
	"""
	need = PROPERTIES[key].need
	where = get_sources(key)

	# lookup: first source in chemicals' order, estimates last
	if isinstance(where, str):
		return find_constant(cas, where, method)

	# tables: first source with a value at T, the chosen one first
	elif where is not None:
		for source in sorted(where, key=lambda source: source.name != method):
			found = table_value(cas, source, T)

			# points are all positive: some fits give zero or less
			if found is None or (need == "point" and found <= 0):
				continue

			return from_source(key, found, source.factor, molweight), source.name

	return None


def find_constant(cas: str, name: str, method: str | None = None) -> Result:
	"""
	Value and source of a constant by its function of `chemicals`, e.g. "Tc"; None if absent.
	"""
	lookup = getattr(chemicals, name)
	methods = list(getattr(chemicals, f"{name}_methods")(cas))

	# the chosen method first, if the compound has data from it
	if method in methods:
		methods = [method] + [other for other in methods if other != method]

	for source in methods:
		value: float | None = lookup(cas, method=source)

		# try the next source if this one has no usable number
		if value is None or not math.isfinite(value):
			continue

		# phenanthrene has 0.869 in the IUPAC table: K/1000
		if name == "Tc" and value < T_C_MIN:
			continue

		return float(value), source

	return None


def find_sources(cas: str, key: str) -> list[str]:
	"""
	Sources of a property, in their default order.
	"""
	where = get_sources(key)

	if isinstance(where, str):
		return list(getattr(chemicals, f"{where}_methods")(cas))

	if where is None:
		return []

	return [source.name for source in where]


def table_value(cas: str, source: Source, T: float) -> float | None:
	"""
	Value at T of a compound in a `chemicals` table, or None.
	"""
	# Zabransky heat capacities are piecewise objects
	if source.table == "heat_capacity.zabransky_dicts":
		return zabransky_value(cas, T)

	data = from_chemicals(source.table)

	# check 1 for unknown CAS
	if cas not in data.index:
		return None

	row = data.loc[cas]

	def value(name: str) -> float | None:
		"""
		A column of the row, else the databank value.
		"""
		if name in row.index:
			found = row[name]
		elif name in ("Tc", "Pc", "Vc", "omega", "Tm"):
			constant = find_constant(cas, name)
			found = None if constant is None else constant[0]
		else:
			return None
		return None if found is None or not math.isfinite(float(found)) else float(found)

	args = [value(column) for column in source.columns]

	# check 2 for undefined values
	if any(arg is None for arg in args):
		return None

	# the table has the value itself, valid only at 298.15 K
	if source.equation is None:
		return args[0] if math.isclose(T, T_REF, abs_tol=0.005) else None

	# never extrapolate: the range of the table
	T_range = table_range(value, source.bounds)
	if T_range is None or not T_range[0] <= T <= T_range[1]:
		return None

	# wrong coefficients can overflow or leave the domain
	try:
		found = call_equation(source.equation, T, args)  # pyright: ignore[reportArgumentType]
	except (OverflowError, ValueError, ZeroDivisionError):
		return None

	return found if math.isfinite(found) else None


def table_range(value: Any, bounds: tuple[str, str] | str | None) -> tuple[float, float] | None:
	"""
	Temperature range of a table row, or None.
	"""
	if bounds is None:
		bounds = ("Tmin", "Tmax|Tc")

	# a function of the coefficients
	if isinstance(bounds, str):
		return getattr(equations, bounds.split(".")[1])(value)

	def bound(text: str) -> float | None:
		for option in text.split("|"):
			# a number alone
			try:
				return float(option)
			except ValueError:
				pass

			match = re.fullmatch(r"(?:([\d.e+-]+)\*)?([A-Za-z_]\w*)?(?:([+-])([\d.]+))?", option)
			if match is None:
				raise ValueError(f"Invalid bound {option!r}")
			factor, name, sign, offset = match.groups()

			found = value(name)
			if found is None:
				continue
			found *= float(factor) if factor else 1.0
			if offset:
				found += float(offset) if sign == "+" else -float(offset)
			return found

		return None

	low, high = bound(bounds[0]), bound(bounds[1])
	return None if low is None or high is None else (low, high)


def zabransky_value(cas: str, T: float) -> float | None:
	"""
	Zabransky liquid heat capacity at T, J/(mol K).
	"""
	tables = chemicals.heat_capacity.zabransky_dicts

	for name in (
		"Zabransky spline, constant-pressure",
		"Zabransky quasipolynomial, constant-pressure",
		"Zabransky spline, averaged heat capacity",
		"Zabransky quasipolynomial, averaged heat capacity",
		"Zabransky spline, saturation",
		"Zabransky quasipolynomial, saturation",
	):
		found: Any = tables[name].get(cas)
		if found is not None and found.Tmin <= T <= found.Tmax:
			return float(found.calculate(T))

	return None


def call_equation(equation: str, T: float, args: list[float]) -> float:
	"""
	Value at T of an equation with its coefficients.
	"""
	module, name = equation.split(".")
	if module == "equations":
		return float(getattr(equations, name)(T, *args))

	# the Landolt-Boernstein Antoine coefficients are in log
	options = {"base": math.e} if equation == "vapor_pressure.Antoine" else {}

	return float(from_chemicals(equation)(T, *args, **options))


def from_chemicals(path: str) -> Any:
	"""
	Get a function or a table of `chemicals` from its "module.name".
	"""
	module, name = path.split(".")
	return getattr(getattr(chemicals, module), name)


def from_source(key: str, value: float, factor: float, molweight: float) -> float:
	"""
	Value of a databank source converted to the unit of PROPERTIES.
	"""
	number = value * factor

	# from mol/m3 to kg/m3 and m3/mol
	if key == "rho_ls":
		number = calc_mass_density(1 / number, molweight)
	elif key == "v_ls":
		number = 1 / number

	return number


def to_source(key: str, value: float, factor: float, molweight: float) -> float:
	"""
	Value converted to the unit of a databank source.
	"""
	# from kg/m3 and m3/mol to mol/m3
	if key == "rho_ls":
		value = 1 / calc_molar_volume(value, molweight)
	elif key == "v_ls":
		value = 1 / value

	return value / factor
