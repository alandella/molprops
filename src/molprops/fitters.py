__all__ = [
	"FITTERS",
	"Fitter",
]

import math
from typing import Any, Callable, NamedTuple

import numpy as np
from chemicals.volume import COSTALD, SNM0
from scipy.optimize import least_squares, minimize, minimize_scalar

from .constants import R_GAS
from .databank import call_equation
from .errors import FitWarning, warn

# (T, y, w, context) -> coefficients, in the order of the columns
type FitFunction = Callable[[np.ndarray, np.ndarray, np.ndarray, dict[str, Any]], list[float]]

# linear coefficients and their weighted sum of squares
type Solution = tuple[np.ndarray, float]


class Fitter(NamedTuple):
	"""
	Fit of an equation, and its columns taken from the table.
	"""

	fit: FitFunction
	fixed: tuple[int, ...] = ()


# helpers


def _lstsq(A: np.ndarray, b: np.ndarray, w: np.ndarray) -> Solution:
	"""
	Weighted linear least squares with scaled columns.
	"""
	Aw = A * w[:, None]
	scale = np.linalg.norm(Aw, axis=0)
	scale[scale == 0] = 1.0
	x = np.linalg.lstsq(Aw / scale, b * w, rcond=None)[0] / scale
	residual = (A @ x - b) * w
	return x, float(residual @ residual)


def _minimize_1d(f: Callable[[float], float], bounds: tuple[float, float]) -> float:
	"""
	Minimum of a function of one variable within bounds.
	"""
	result: Any = minimize_scalar(f, bounds=bounds, method="bounded")
	x = float(result.x)
	if not result.success:
		warn(f"no convergence: {result.message}", FitWarning)

	# a minimum on a bound may lie beyond it
	low, high = bounds
	if min(x - low, high - x) < 1e-4 * (high - low):
		warn(f"a parameter at the bound of its search range [{low:.4g}, {high:.4g}]", FitWarning)

	return x


def _separable(solve: Callable[[float], Solution], bounds: tuple[float, float]) -> tuple[np.ndarray, float]:
	"""
	Best nonlinear parameter within bounds, and its linear fit.
	"""
	p = _minimize_1d(lambda p: solve(p)[1], bounds)
	return solve(p)[0], p


def _multistart(f: Callable[[np.ndarray], float], starts: list[np.ndarray]) -> Any:
	"""
	Best Nelder-Mead minimum over several starting points.
	"""
	best = min((minimize(f, start, method="Nelder-Mead") for start in starts), key=lambda r: r.fun)
	if not best.success:
		warn(f"no convergence: {best.message}", FitWarning)

	return best


# factories, for equations that differ only in a constant


def _wagner(powers: tuple[float, ...]) -> FitFunction:
	"""
	Fit of a Wagner equation with the given powers of tau.
	"""
	def fit(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
		T_c, P_c = context["Tc"], context["Pc"]
		Tr = T / T_c
		tau = 1 - Tr

		A = np.column_stack([tau**n for n in powers])
		x, _ = _lstsq(A, Tr * np.log(y / P_c), w)

		return [T_c, P_c, *x]

	return fit


def _antoine(log: Callable[[np.ndarray], np.ndarray]) -> FitFunction:
	"""
	Fit of the Antoine equation, in the base of log.
	"""
	def fit(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
		def solve(C: float) -> Solution:
			A = np.column_stack([np.ones_like(T), -1 / (T + C)])
			return _lstsq(A, log(y), w)

		# T + C stays positive
		x, C = _separable(solve, (-0.95 * T.min(), 200.0))

		return [x[0], x[1], C]

	return fit


def _polynomial(scale: float = 1.0) -> FitFunction:
	"""
	Fit of a quartic in T to y / scale, with relative weights.
	"""
	def fit(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
		A = np.column_stack([T**n for n in range(5)])
		x, _ = _lstsq(A, y / scale, w * scale / y)

		return list(x)

	return fit


def _linear(equation: str) -> FitFunction:
	"""
	Fit of an equation linear in its free coefficients.
	"""
	def fit(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
		columns = context["columns"]
		fixed = {i: columns[i] for i in context["fixed"]}
		free = [i for i in range(len(columns)) if i not in fixed]

		def args(values: np.ndarray) -> list[float]:
			out = [0.0] * len(columns)
			for i, name in fixed.items():
				out[i] = float(context[name])
			for i, value in zip(free, values):
				out[i] = float(value)
			return out

		def curve(values: np.ndarray) -> np.ndarray:
			return np.array([call_equation(equation, float(T_i), args(values)) for T_i in T])

		base = curve(np.zeros(len(free)))
		A = np.column_stack([curve(unit) - base for unit in np.eye(len(free))])
		x, _ = _lstsq(A, y - base, w / y)

		return args(x)

	return fit


# fitters of single equations


def _fit_eq101(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of DIPPR 101.
	"""
	def solve(E: float) -> Solution:
		A = np.column_stack([np.ones_like(T), 1 / T, np.log(T), T**E])
		return _lstsq(A, np.log(y), w)

	# the integer exponents of the Perry tables, from -15 to 10
	E = min((float(E) for E in range(-15, 11) if E != 0), key=lambda E: solve(E)[1])

	# a real exponent near the best integer, if it fits better; the
	# window is no limit, so no warning at its ends
	result: Any = minimize_scalar(lambda E: solve(E)[1], bounds=(E - 1.0, E + 1.0), method="bounded")
	if solve(float(result.x))[1] < solve(E)[1]:
		E = float(result.x)

	x, _ = solve(E)
	return [*x, E]


def _fit_eq106(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of DIPPR 106.
	"""
	T_c = context["Tc"]
	Tr = T / T_c
	log_tau = np.log(1 - Tr)

	# Tc, A and the exponents B, C, D and possibly E
	n_exponents = len(context["columns"]) - 2
	A = np.column_stack([np.ones_like(T), *(Tr**i * log_tau for i in range(n_exponents))])
	x, _ = _lstsq(A, np.log(y), w)

	return [T_c, math.exp(x[0]), *x[1:]]


def _fit_eq105(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of DIPPR 105.
	"""
	T_c = context["Tc"]

	def solve(D: float) -> Solution:
		u = (1 - T / T_c) ** D
		A = np.column_stack([np.ones_like(T), u])
		return _lstsq(A, np.log(y), w)

	x, D = _separable(solve, (0.05, 1.5))

	# ln y = (ln A - ln B) - ln B u
	log_B = -x[1]
	log_A = x[0] + log_B

	return [math.exp(log_A), math.exp(log_B), T_c, D]


def _fit_rho_vdi_ppds(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of the VDI PPDS liquid density.
	"""
	T_c, MW = context["Tc"], context["MW"]
	tau = 1 - T / T_c
	# from mol/m3 to kg/m3, as an array
	rho = y * MW / 1000

	A = np.column_stack([np.ones_like(T), tau**0.35, tau ** (2 / 3), tau, tau ** (4 / 3)])
	x, _ = _lstsq(A, rho, w / rho)

	return [T_c, *x, MW]


def _fit_rho_costald(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of the COSTALD liquid volume.
	"""
	T_c = context["Tc"]
	V = 1 / y

	# V0 and V0 Vdelta of the correlation itself, at Vchar = 1
	V0 = np.array([COSTALD(T_i, T_c, 1.0, 0.0) for T_i in T])
	V1 = np.array([COSTALD(T_i, T_c, 1.0, 1.0) for T_i in T])

	x, _ = _lstsq(np.column_stack([V0, -(V0 - V1)]), V, w / V)

	return [T_c, x[0], x[1] / x[0]]


def _fit_rho_rackett(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of the Rackett liquid volume.
	"""
	T_c, P_c = context["Tc"], context["Pc"]
	exponent = 1 + (1 - T / T_c) ** (2 / 7)

	x, _ = _lstsq(exponent[:, None], np.log(1 / y) - math.log(R_GAS * T_c / P_c), w)

	return [T_c, P_c, math.exp(x[0])]


def _fit_rho_snm0(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of the Mchaweh-Moshfeghian volume shift.
	"""
	T_c, V_c, omega = context["Tc"], context["Vc"], context["omega"]

	def ssr(delta: float) -> float:
		rho = np.array([1 / SNM0(T_i, T_c, V_c, omega, delta) for T_i in T])
		return float(np.sum(((rho / y - 1) * w) ** 2))

	return [T_c, V_c, omega, _minimize_1d(ssr, (-1.0, 1.0))]


def _fit_ppds9(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of the PPDS9 dynamic viscosity.
	"""
	def split(p: np.ndarray) -> tuple[float, float]:
		return float(T.max() + math.exp(p[0])), float(T.min() - math.exp(p[1]))

	def solve(p: np.ndarray) -> Solution:
		C, D = split(p)
		z = (C - T) / (T - D)
		return _lstsq(np.column_stack([np.ones_like(T), np.cbrt(z), z ** (4 / 3)]), np.log(y), w)

	starts = [
		np.array([math.log(dC), math.log(dD)])
		for dC in (50.0, 300.0, 1000.0)
		for dD in (20.0, 0.5 * float(T.min()))
	]
	best = _multistart(lambda p: solve(p)[1], starts)
	C, D = split(best.x)
	x, _ = solve(best.x)

	return [x[1], x[2], C, D, math.exp(x[0])]


def _fit_mu_vn2(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Viswanath-Natarajan two-parameter, log10 mu = A + B/T: linear.
	"""
	x, _ = _lstsq(np.column_stack([np.ones_like(T), 1 / T]), np.log10(y), w)

	return list(x)


def _fit_viswanath_natarajan_3(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of the Viswanath-Natarajan 3-parameter dynamic viscosity.
	"""
	def solve(C: float) -> Solution:
		A = np.column_stack([np.ones_like(T), 1 / (C - T)])
		return _lstsq(A, np.log10(y), w)

	x, C = _separable(solve, (-1000.0, 0.95 * T.min()))

	return [x[0], x[1], C]


def _fit_eq102(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of DIPPR 102.
	"""
	A = np.column_stack([np.ones_like(T), np.log(T)])
	x, _ = _lstsq(A, np.log(y), w)

	def residual(p: np.ndarray) -> np.ndarray:
		log_A, B, C, D = p
		denominator = 1 + C / T + D / T**2
		if np.any(denominator <= 0):
			return np.full_like(T, 1e3)
		return (log_A + B * np.log(T) - np.log(denominator) - np.log(y)) * w

	# 5000 evaluations: the default 400 stop good fits short
	result = least_squares(residual, [x[0], x[1], 0.0, 0.0], x_scale=[1.0, 1.0, T.mean(), T.mean() ** 2], max_nfev=5000)  # pyright: ignore[reportArgumentType]
	if not result.success:
		warn(f"no convergence: {result.message}", FitWarning)
	p = result.x

	return [math.exp(p[0]), p[1], p[2], p[3]]


def _fit_refprop_sigma(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of the REFPROP surface tension.
	"""
	T_c = context["Tc"]
	tau = 1 - T / T_c
	relative = w / y

	# one term
	A = np.column_stack([np.ones_like(T), np.log(tau)])
	x, _ = _lstsq(A, np.log(y), w)
	n0 = x[1]
	best = (float(np.sum(((math.exp(x[0]) * tau**n0 - y) * relative) ** 2)), [math.exp(x[0]), n0])

	def solve(n: np.ndarray) -> Solution:
		return _lstsq(np.column_stack([tau**n_i for n_i in n]), y, relative)

	# two and three terms, from several starts
	for starts in (
		[np.array([n0, n0 + d]) for d in (-1.0, 0.5, 1.0)],
		[np.array([n0, n0 + d, n0 + 2 * d]) for d in (-0.5, 0.5, 1.0)],
	):
		# more terms only if one is not already exact to rounding
		found = _multistart(lambda n: solve(n)[1], starts)
		if best[0] > len(T) * 1e-24 and found.fun < 0.1 * best[0]:
			sigmas, _ = solve(found.x)
			best = (found.fun, [value for pair in zip(sigmas, found.x) for value in pair])

	terms = best[1] + [0.0] * (6 - len(best[1]))
	return [T_c, *terms]


def _fit_jasper(T: np.ndarray, y: np.ndarray, w: np.ndarray, context: dict[str, Any]) -> list[float]:
	"""
	Fit of the Jasper surface tension.
	"""
	A = np.column_stack([np.ones_like(T), -(T - 273.15)])
	x, _ = _lstsq(A, 1000 * y, w / y)

	return list(x)


# fitter of each equation, and its columns from the data table
FITTERS: dict[str, Fitter] = {
	"dippr.EQ101": Fitter(_fit_eq101),
	"vapor_pressure.Wagner_original": Fitter(_wagner((1, 1.5, 3, 6)), (0, 1)),
	"vapor_pressure.Wagner": Fitter(_wagner((1, 1.5, 2.5, 5)), (0, 1)),
	"equations.Antoine_10": Fitter(_antoine(np.log10)),
	"vapor_pressure.Antoine": Fitter(_antoine(np.log)),
	"dippr.EQ106": Fitter(_fit_eq106, (0,)),
	"phase_change.PPDS12": Fitter(_linear("phase_change.PPDS12"), (0,)),
	"dippr.EQ105": Fitter(_fit_eq105, (2,)),
	"equations.rho_VDI_PPDS": Fitter(_fit_rho_vdi_ppds, (0, 6)),
	"equations.rho_SNM0": Fitter(_fit_rho_snm0, (0, 1, 2)),
	"equations.rho_COSTALD": Fitter(_fit_rho_costald, (0,)),
	"equations.rho_Rackett": Fitter(_fit_rho_rackett, (0, 1)),
	"heat_capacity.Poling": Fitter(_polynomial(R_GAS)),
	"dippr.EQ100": Fitter(_polynomial()),
	"viscosity.PPDS9": Fitter(_fit_ppds9),
	"viscosity.Viswanath_Natarajan_3": Fitter(_fit_viswanath_natarajan_3),
	"equations.mu_VN2": Fitter(_fit_mu_vn2),
	"dippr.EQ102": Fitter(_fit_eq102),
	"interface.REFPROP_sigma": Fitter(_fit_refprop_sigma, (0,)),
	"interface.Somayajulu": Fitter(_linear("interface.Somayajulu"), (0,)),
	"interface.Jasper": Fitter(_fit_jasper),
}
