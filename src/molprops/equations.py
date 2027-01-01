"""
Equations that `chemicals` does not have in the form molprops needs, in SI units:
- of the databank tables, called by call_equation as "equations.name", with the coefficients in the order of the columns of PROPERTIES;
- of the estimates, called by estimate.py and utils.py.
"""

__all__ = [
	"Antoine_10",
	"mu_VN2",
	"PPDS9_range",
	"Peng_Robinson_lnphi",
	"Peng_Robinson_volume",
	"Przedziecki_Sridhar",
	"Rackett_parameter",
	"Riedel_Plank_Miller",
	"rho_COSTALD",
	"rho_Rackett",
	"rho_SNM0",
	"rho_VDI_PPDS",
]

import math
from typing import Callable

from chemicals.vapor_pressure import Antoine
from chemicals.volume import COSTALD, SNM0, Rackett, volume_VDI_PPDS
from thermo.eos import PR
from thermo.viscosity import determine_PPDS9_limits

from .constants import P_ATM, R_GAS


# vapour pressure


def Antoine_10(T: float, A: float, B: float, C: float) -> float:
	"""
	Antoine equation in log 10, Pa and K (Poling tables).
	"""
	return float(Antoine(T, A, B, C, base=10.0))


def Riedel_Plank_Miller(T: float, Tb: float, Tc: float, Pc: float) -> float:
	"""
	Riedel-Plank-Miller vapour pressure through Tb and Tc, Pa.
	"""
	Tr, Tbr = T / Tc, Tb / Tc

	# G and k such that P is 1 atm at Tb and Pc at Tc
	h = Tbr * math.log(Pc / P_ATM) / (1 - Tbr)
	G = 0.4835 + 0.4605 * h
	k = (h / G - (1 + Tbr)) / ((3 + Tbr) * (1 - Tbr) ** 2)

	return Pc * math.exp(-G / Tr * (1 - Tr**2 + k * (3 + Tr) * (1 - Tr) ** 3))


# natural logarithm of the fugacity coefficient


def Peng_Robinson_lnphi(T: float, P: float, phase: str, Tc: float, Pc: float, omega: float) -> float:
	"""
	Peng-Robinson ln phi of the root "l" or "g"; not a number without that root.
	"""
	found = getattr(PR(Tc=Tc, Pc=Pc, omega=omega, T=T, P=P), f"lnphi_{phase}", None)
	return float(found) if found is not None else float("nan")


# saturated liquid density, in mol/m3 as the rho_ls tables


def rho_VDI_PPDS(T: float, Tc: float, rhoc: float, A: float, B: float, C: float, D: float, MW: float) -> float:
	"""
	VDI PPDS liquid density, as mol/m3.
	"""
	return 1.0 / volume_VDI_PPDS(T, Tc, rhoc, A, B, C, D, MW)


def rho_COSTALD(T: float, Tc: float, Vchar: float, omega_SRK: float) -> float:
	"""
	COSTALD liquid density, as mol/m3.
	"""
	return 1.0 / COSTALD(T, Tc, Vchar, omega_SRK)


def rho_Rackett(T: float, Tc: float, Pc: float, Z_RA: float) -> float:
	"""
	Rackett density with the fitted Rackett parameter, as mol/m3.
	"""
	return 1.0 / Rackett(T, Tc, Pc, Z_RA)


def rho_SNM0(T: float, Tc: float, Vc: float, omega: float, delta_SRK: float) -> float:
	"""
	Mchaweh-Moshfeghian liquid density, as mol/m3.
	"""
	return 1.0 / SNM0(T, Tc, Vc, omega, delta_SRK)


# molar volumes, m3/mol


def Rackett_parameter(T: float, V: float, Tc: float, Pc: float) -> float:
	"""
	Z_RA such that the Rackett curve passes through (T, V).
	"""
	return (V * Pc / (R_GAS * Tc)) ** (1 / (1 + (1 - T / Tc) ** (2 / 7)))


def Peng_Robinson_volume(T: float, P: float, Tc: float, Pc: float, omega: float) -> float:
	"""
	Peng-Robinson vapour volume; not a number without that root.
	"""
	found = getattr(PR(Tc=Tc, Pc=Pc, omega=omega, T=T, P=P), "V_g", None)
	return float(found) if found is not None else float("nan")


# liquid dynamic viscosity


def mu_VN2(T: float, A: float, B: float) -> float:
	"""
	Viswanath-Natarajan 2-parameter dynamic viscosity, base 10, Pa s.
	"""
	return 10.0 ** (A + B / T)


def PPDS9_range(value: Callable[[str], float | None]) -> tuple[float, float]:
	"""
	Range of the PPDS9 dynamic viscosity within the liquid.
	"""
	coefficients = [value(name) for name in ("A", "B", "C", "D", "E")]
	T_m, T_c = value("Tm"), value("Tc")

	T_min, T_max = determine_PPDS9_limits(coefficients, T_m, T_c)
	if T_m is not None:
		T_min = max(T_min, T_m)
	if T_c is not None:
		T_max = min(T_max, T_c)

	return float(T_min), float(T_max)


def Przedziecki_Sridhar(Tm: float, Tc: float, Pc: float, Vc: float, omega: float, MW: float, V: float, Vm: float) -> float:
	"""
	Przedziecki-Sridhar liquid dynamic viscosity, Pa s.
	"""
	Pc, Vc, V, Vm = Pc * 1e-5, Vc * 1e6, V * 1e6, Vm * 1e6

	E = -1.12 + Vc / (12.94 + 0.10 * MW - 0.23 * Pc + 0.0424 * Tm - 11.58 * Tm / Tc)
	V0 = 0.0085 * omega * Tc - 2.02 + Vm / (0.342 * Tm / Tc + 0.894)

	# undefined where V <= V0
	if V <= V0 or E == 0:
		return float("nan")

	return V0 / (E * (V - V0)) * 1e-3
