__all__ = [
	"Estimate",
]

import math
from typing import TYPE_CHECKING, Callable

from chemicals.acentric import LK_omega
from chemicals.dipole import dipole_moment
from chemicals.heat_capacity import Dadgostar_Shaw, Lastovka_Shaw, Rowlinson_Poling
from chemicals.interface import Sastri_Rao
from chemicals.phase_change import Chen, Riedel, Vetere, Watson
from chemicals.thermal_conductivity import Chung, Eucken_modified, Gharagheizi_liquid, Sato_Riedel
from chemicals.vapor_pressure import Ambrose_Walton
from chemicals.viscosity import Letsou_Stiel, Lucas_gas, Yoon_Thodos
from chemicals.volume import COSTALD, COSTALD_compressed, Rackett, Yamada_Gunn
from scipy.optimize import brentq
from thermo.eos import PR

from .constants import MU_L_BLEND, P_ATM, PHASES, R_GAS, T_REF
from .equations import Przedziecki_Sridhar, Riedel_Plank_Miller
from .errors import EstimateWarning, NoValueError, warn
from .groups import Groups, read_value
from .properties import PROPERTIES, check_key
from .utils import Result, Results, find_lnphi, find_vapour_volume, fit_rackett, invert_volume, positive

# type hints only: avoids a circular import
if TYPE_CHECKING:
	from .molecule import Molecule


class Estimate:
	"""
	Estimated property values from group contribution methods.
	"""

	def __init__(self, molecule: "Molecule") -> None:
		self._molecule = molecule
		self._groups = Groups(molecule.mol)
		self._notes: list[str] = []

	@property
	def groups(self) -> dict[str, dict[str, int] | None]:
		"""
		Groups of the molecule and their number, by method; None where a method does not cover it.
		"""
		return self._groups.get_counts()

	def add_estimate(self, keys: list[str]) -> None:
		"""
		Fill Est Data of the given properties, in the given order.
		"""
		for key in keys:
			check_key(key)
		data = self._molecule.data

		# the columns as they were, restored if a row fails
		saved = {name: (row["Est Data"], row["Est Method"]) for name, row in data.items()}
		self._notes = []

		# in the order of PROPERTIES, to use the estimates above
		for name in keys:
			row = data[name]
			point = PROPERTIES[name].need == "point"

			# set variables
			T = T_REF if row["T [K]"] is None else row["T [K]"]
			P = P_ATM

			# get property: a failed row leaves the table as it was
			try:
				found = self.calc(name, T, P)
			except Exception as error:
				for other, (value, method) in saved.items():
					data[other].update({"Est Data": value, "Est Method": method})
				# bad values, and arithmetic out of range (MW 0, overflow)
				if not isinstance(error, (ValueError, ArithmeticError)):
					raise
				hint = " (no group contribution matched)" if self._groups.joback is None and self._groups.gani is None else ""
				raise NoValueError(f"Cannot estimate {name!r}{hint}: {error}") from error

			# store value and method
			row["Est Data"], row["Est Method"] = found if found is not None else (None, None)

			# what the table shows without a usable value
			at = f" at {T:.2f} K" if point else ""
			if found is None:
				self._note(f"no estimate of {name}{at}")
			elif not math.isfinite(found[0]):
				self._note(f"{name} is not finite{at}")

		# one warning for the whole call
		if self._notes:
			warn(f"Estimates of {self._molecule.label}: {'; '.join(self._notes)}", EstimateWarning)

	def calc(self, key: str, T: float = T_REF, P: float = P_ATM) -> Result:
		"""
		Estimate of a property at (T, P), without writing the table.
		"""
		if not hasattr(self, f"_calc_{key}"):
			raise NoValueError(f"No estimate method for {key!r}")

		# no value where the phase of the row does not exist or is unknown
		phase = PHASES.get(key)
		try:
			exists = self._molecule.check_phase(key, T)
		except NoValueError as error:
			# saturation rows need T_c, as their methods do
			if phase == "saturation":
				raise
			self._note(f"phase unknown: {error}")
			return None

		if not exists:
			if phase == "liquid":
				self._note(f"no liquid at {T:.2f} K, at or above T_nb")
			elif phase == "vapour":
				self._note(f"no vapour at {T:.2f} K, below T_nb")
			return None

		# the methods are tried in order, up to the first value
		return self._first(key, T, P)

	def calc_all(self, key: str, T: float = T_REF, P: float = P_ATM) -> list[tuple[float, str]]:
		"""
		Estimates of a property at (T, P) by every method that gives one; the first is that of calc.
		"""
		# the remarks are for calc: these leave no trace
		notes, self._notes = self._notes, []
		found: list[tuple[float, str]] = []
		try:
			if self.calc(key, T, P) is not None:
				for result in getattr(self, f"_calc_{key}")(T, P):
					found.append(result)
		except (ValueError, ArithmeticError):
			# a later method may need a value that the table does not have
			if not found:
				raise
		finally:
			self._notes = notes

		return found

	# 1. critical properties

	def _calc_T_c(self, T: float, P: float) -> Results:
		"""
		Critical temperature estimate.
		"""
		# Joback with the measured normal boiling point, if any
		T_nb = self._molecule.get_best("T_nb", estimated=False)
		if T_nb is not None:
			value = read_value(self._groups.get_joback_tnb(T_nb), "critical_temperature", "K")
			if value is not None:
				yield value, "JOBACK_TNB"

		# name in Abdulelah-Gani, name in Joback, unit
		wanted = ("critical_temperature", "critical_temperature", "K")
		yield from self._groups.find(wanted)

	def _calc_P_c(self, T: float, P: float) -> Results:
		"""
		Critical pressure estimate.
		"""
		# name in Abdulelah-Gani, name in Joback, unit
		wanted = ("critical_pressure", "critical_pressure", "Pa")
		yield from self._groups.find(wanted)

	def _calc_v_c(self, T: float, P: float) -> Results:
		"""
		Critical volume estimate.
		"""
		# name in Abdulelah-Gani, name in Joback, unit
		wanted = ("critical_volume", "critical_volume", "m**3/mol")
		yield from self._groups.find(wanted)

	def _calc_Z_c(self, T: float, P: float) -> Results:
		"""
		Critical compressibility factor from est data.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		v_c = self._molecule.get_best("v_c")

		yield P_c * v_c / (R_GAS * T_c), "DEFINITION"

	def _calc_omega(self, T: float, P: float) -> Results:
		"""
		Acentric factor estimate.
		"""
		# the measured normal boiling point, if any
		T_nb = self._molecule.get_best("T_nb", estimated=False)

		# Lee-Kesler with the known T_nb and the best T_c and P_c
		if T_nb is not None:
			T_c = self._molecule.get_best("T_c")
			P_c = self._molecule.get_best("P_c")
			value = float(LK_omega(T_nb, T_c, P_c))
			if math.isfinite(value):
				yield value, "LEE_KESLER"

		# name in Abdulelah-Gani, name in Joback, unit
		wanted = ("acentric_factor", "acentric_factor", "dimensionless")
		yield from self._groups.find(wanted)

	# 2. vapor liquid equilibrium

	def _calc_T_nb(self, T: float, P: float) -> Results:
		"""
		Normal boiling point estimate.
		"""
		value = read_value(self._groups.joback, "normal_boiling_point", "K")
		if value is not None:
			yield value, "JOBACK"

		# fallback: T where Ambrose-Walton P_sat is 1 atm
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")

		# no value: omega from LEE_KESLER would echo the measured T_nb
		if self._molecule.data["omega"]["Est Method"] == "LEE_KESLER" and self._molecule.get_best("omega", estimated=False) is None:
			self._note("Ambrose-Walton T_nb: omega is from the measured T_nb")
			return

		def excess(T_b: float) -> float:
			return Ambrose_Walton(T_b, T_c, P_c, omega) - P_ATM

		# P_sat must cross 1 atm between 0.1% T_c and 99.9% T_c
		low, high = 0.001 * T_c, 0.999 * T_c
		if excess(low) >= 0 or excess(high) <= 0:
			self._note("Ambrose-Walton T_nb: P_sat never reaches 1 atm")
			return
		root, _ = brentq(excess, low, high, full_output=True)
		value = float(root)

		# a bad T_c can put the boiling point below the melting point
		T_m = self._molecule.get_best("T_m", estimated=False)
		if T_m is not None and value <= T_m:
			self._note(f"Ambrose-Walton T_nb: {value:.2f} K is not above T_m")
			return

		self._note("T_nb from T_c, P_c and omega")
		yield value, "AMBROSE_WALTON"

	def _calc_T_m(self, T: float, P: float) -> Results:
		"""
		Melting point estimate.
		"""
		value = read_value(self._groups.joback, "fusion_temperature", "K")
		if value is not None:
			yield value, "JOBACK"

	def _calc_P_sat(self, T: float, P: float) -> Results:
		"""
		Vapour pressure estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")

		# no saturation at and above the critical point
		if T >= T_c:
			return

		# Riedel-Plank-Miller through the measured T_nb and (T_c, P_c)
		T_nb = self._molecule.get_best("T_nb", estimated=False)
		if T_nb is not None and T_nb < T_c and P_c > P_ATM:
			value = positive(Riedel_Plank_Miller(T, T_nb, T_c, P_c))
			if value is not None:
				yield value, "RIEDEL_PLANK_MILLER"

		# fallback: Ambrose-Walton
		value = positive(Ambrose_Walton(T, T_c, P_c, omega))
		if value is not None:
			yield value, "AMBROSE_WALTON"

	def _calc_Dh_ev(self, T: float, P: float) -> Results:
		"""
		Enthalpy of evaporation estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		T_nb = self._molecule.get_best("T_nb")

		# no evaporation at and above the critical point
		if T >= T_c:
			return

		# order of preference: corresponding-states correlations at T_nb
		correlations: list[tuple[str, Callable]] = [
			("VETERE", Vetere),
			("CHEN", Chen),
			("RIEDEL", Riedel),
		]

		if T_nb < T_c:
			for method, correlation in correlations:
				Dh_nb = positive(correlation(T_nb, T_c, P_c))
				if Dh_nb is not None:
					yield float(Watson(T, Dh_nb, T_nb, T_c)), f"{method}+WATSON"

		# Joback: its value is at its own T_nb, not at the one in the table
		Dh_jb = read_value(self._groups.joback, "vaporization_enthalpy", "J/mol")
		T_nb_jb = read_value(self._groups.joback, "normal_boiling_point", "K")
		if Dh_jb is not None and T_nb_jb is not None and Dh_jb > 0 and T_nb_jb < T_c:
			yield float(Watson(T, Dh_jb, T_nb_jb, T_c)), "JOBACK+WATSON"

	def _calc_phi_sat(self, T: float, P: float) -> Results:
		"""
		Saturated vapour fugacity coefficient estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")

		# no saturation at and above the critical point
		if T >= T_c:
			return

		# the vapour at its own vapour pressure, not at P
		P_sat = self._first("P_sat", T, P)
		if P_sat is None:
			return

		found = find_lnphi(T, P_sat[0], "g", T_c, P_c, omega)
		if found is None:
			self._note(f"phi_sat: no Peng-Robinson vapour root at {T:.2f} K and P_sat")
			return

		yield math.exp(found[0]), found[1]

	def _calc_phi_l(self, T: float, P: float) -> Results:
		"""
		Liquid fugacity coefficient estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")

		found = find_lnphi(T, P, "l", T_c, P_c, omega)
		if found is None:
			self._note(f"phi_l: no Peng-Robinson liquid root at {T:.2f} K")
			return

		yield math.exp(found[0]), found[1]

	def _calc_phi_v(self, T: float, P: float) -> Results:
		"""
		Vapour fugacity coefficient estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")

		found = find_lnphi(T, P, "g", T_c, P_c, omega)
		if found is None:
			self._note(f"phi_v: no Peng-Robinson vapour root at {T:.2f} K")
			return

		yield math.exp(found[0]), found[1]

	# 3. volumetric properties

	def _calc_v_ls(self, T: float, P: float) -> Results:
		"""
		Saturated liquid molar volume estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		v_c = self._molecule.get_best("v_c")
		omega = self._molecule.get_best("omega")

		# no saturation at and above the critical point
		if T >= T_c:
			return

		# Rackett through a measured point, if any
		molweight = self._molecule.molweight
		Z_RA = fit_rackett(self._molecule.data, molweight, T_c, P_c)
		if Z_RA is not None:
			value = positive(Rackett(T, T_c, P_c, Z_RA))
			if value is not None:
				yield value, "RACKETT"

		# order of preference: corresponding-states correlations
		correlations: list[tuple[str, Callable, tuple]] = [
			("YAMADA_GUNN", Yamada_Gunn, (T_c, P_c, omega)),
			("COSTALD", COSTALD, (T_c, v_c, omega)),
		]

		for method, correlation, args in correlations:
			value = positive(correlation(T, *args))
			if value is not None:
				yield value, method

	def _calc_v_l(self, T: float, P: float) -> Results:
		"""
		Compressed liquid molar volume estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")

		# vapour pressure and saturated volume at the same T
		P_sat = self._first("P_sat", T, P)
		v_ls = self._first("v_ls", T, P)
		if P_sat is None or v_ls is None:
			return

		value = positive(COSTALD_compressed(T, P, P_sat[0], T_c, P_c, omega, v_ls[0]))

		if value is not None:
			yield value, "COSTALD"

	def _calc_v_v(self, T: float, P: float) -> Results:
		"""
		Vapour molar volume estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")

		# above T_c is perfect gas
		if T >= T_c:
			yield R_GAS * T / P, "PERFECT_GAS"
			return

		found = find_vapour_volume(T, P, T_c, P_c, omega)
		if found is not None:
			yield found
			if found[1] != "PERFECT_GAS":
				yield R_GAS * T / P, "PERFECT_GAS"

	def _calc_v_vs(self, T: float, P: float) -> Results:
		"""
		Saturated vapour molar volume estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")

		# no saturation at and above the critical point
		if T >= T_c:
			return

		# the vapour at its own vapour pressure, not at P
		P_sat = self._first("P_sat", T, P)
		if P_sat is None or positive(P_sat[0]) is None:
			return

		found = find_vapour_volume(T, P_sat[0], T_c, P_c, omega)
		if found is not None:
			yield found
			if found[1] != "PERFECT_GAS":
				yield R_GAS * T / P_sat[0], "PERFECT_GAS"

	def _calc_rho_ls(self, T: float, P: float) -> Results:
		"""
		Saturated liquid density estimate, from v_ls.
		"""
		found = invert_volume(self._first("v_ls", T, P), self._molecule.molweight)
		if found is not None:
			yield found

	def _calc_rho_vs(self, T: float, P: float) -> Results:
		"""
		Saturated vapour density estimate, from v_vs.
		"""
		found = invert_volume(self._first("v_vs", T, P), self._molecule.molweight)
		if found is not None:
			yield found

	def _calc_rho_l(self, T: float, P: float) -> Results:
		"""
		Compressed liquid density estimate, from v_l.
		"""
		found = invert_volume(self._first("v_l", T, P), self._molecule.molweight)
		if found is not None:
			yield found

	def _calc_rho_v(self, T: float, P: float) -> Results:
		"""
		Vapour density estimate, from v_v.
		"""
		found = invert_volume(self._first("v_v", T, P), self._molecule.molweight)
		if found is not None:
			yield found

	# 4. thermochemical properties

	def _calc_Dh0_f(self, T: float, P: float) -> Results:
		"""
		Enthalpy of formation estimate (ideal gas).
		"""
		# name in Abdulelah-Gani, name in Joback, unit
		wanted = ("ig_formation_enthalpy", "ig_enthalpy_formation", "J/mol")
		yield from self._groups.find(wanted)

	def _calc_Dg0_f(self, T: float, P: float) -> Results:
		"""
		Gibbs energy of formation estimate (ideal gas).
		"""
		# name in Abdulelah-Gani, name in Joback, unit
		wanted = ("ig_formation_gibbs", "ig_gibbs_formation", "J/mol")
		yield from self._groups.find(wanted)

	def _calc_Cp_ig(self, T: float, P: float) -> Results:
		"""
		Ideal-gas heat capacity estimate.
		"""
		# a monatomic gas: translation only, exactly 5/2 R
		if self._molecule.monatomic:
			yield 2.5 * R_GAS, "MONATOMIC"

		# a diatomic: rigid rotor, 7/2 R; heavy halogens vibrate already
		if self._molecule.diatomic and self._molecule.formula not in ("Cl2", "Br2", "I2"):
			yield 3.5 * R_GAS, "RIGID_ROTOR"

		# Joback cubic, if it has all four coefficients (not pyridine)
		jb = self._groups.joback
		params = jb.heat_capacity_ideal_gas_params if jb is not None else None
		if jb is not None and params is not None and len(params) == 4:
			value = positive(jb.heat_capacity_ideal_gas(T).to("J/(mol*K)").magnitude)
			if value is not None:
				yield value, "JOBACK"

		# fallback: Lastovka-Shaw
		alpha = self._molecule.similarity_variable
		cyclic = self._molecule.cyclic_aliphatic
		molweight = self._molecule.molweight
		value = positive(Lastovka_Shaw(T, alpha, cyclic, MW=molweight))
		if value is not None:
			yield value, "LASTOVKA_SHAW"

	def _calc_Cp_l(self, T: float, P: float) -> Results:
		"""
		Liquid heat capacity estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		omega = self._molecule.get_best("omega")

		# Rowlinson-Poling, on the ideal-gas value at the same T:
		result = self._first("Cp_ig", T, P)
		if result is not None:
			Cp_ig, method = result
			value = positive(Rowlinson_Poling(T, T_c, omega, Cp_ig))
			if value is not None:
				yield value, f"{method}+ROWLINSON_POLING"

		# fallback: Dadgostar-Shaw, from the similarity variable alone
		alpha = self._molecule.similarity_variable
		molweight = self._molecule.molweight
		value = positive(Dadgostar_Shaw(T, alpha, MW=molweight))
		if value is not None:
			yield value, "DADGOSTAR_SHAW"

	def _calc_Cp_g(self, T: float, P: float) -> Results:
		"""
		Real-gas heat capacity estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")

		result = self._first("Cp_ig", T, P)
		if result is None:
			return
		Cp_ig, method = result

		# above T_c: ideal gas
		if T >= T_c:
			yield Cp_ig, f"{method}+IDEAL_GAS"
			return

		# Peng-Robinson residual of the vapour root
		eos = PR(Tc=T_c, Pc=P_c, omega=omega, T=T, P=P)
		Cp_dep = getattr(eos, "Cp_dep_g", None)
		if Cp_dep is not None and math.isfinite(Cp_dep):
			yield Cp_ig + float(Cp_dep), f"{method}+PENG_ROBINSON"

		# below T_c with only a liquid root: ideal gas
		yield Cp_ig, f"{method}+IDEAL_GAS"

	# 5. transport properties

	def _calc_mu_l(self, T: float, P: float) -> Results:
		"""
		Liquid dynamic viscosity estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")

		# weight of Letsou-Stiel: 0 below, 1 above, smooth step within
		T_r_low, T_r_high = MU_L_BLEND
		x = min(max((T / T_c - T_r_low) / (T_r_high - T_r_low), 0.0), 1.0)
		w = 3 * x**2 - 2 * x**3

		# low temperature: Joback, else Przedziecki-Sridhar
		low = next(self._find_mu_low(T, P), None) if w < 1 else None
		if w < 1 and low is None:
			self._note("mu_l: no Joback dynamic viscosity groups, no Przedziecki-Sridhar value")

		# high temperature: Letsou-Stiel
		molweight = self._molecule.molweight
		value = positive(Letsou_Stiel(T, molweight, T_c, P_c, omega))
		high = (value, "LETSOU_STIEL") if value is not None else None

		# outside the window one method alone, within it both or none
		if w == 0:
			found = low
		elif w == 1:
			found = high
		elif low is not None and high is not None:
			found = math.exp((1 - w) * math.log(low[0]) + w * math.log(high[0])), f"{low[1]}+LETSOU_STIEL"
		else:
			found = None
		if found is None:
			return
		yield found

		# then each method on its own, for calc_all
		for other in (*self._find_mu_low(T, P), high):
			if other is not None and other[1] != found[1]:
				yield other

	def _calc_mu_g(self, T: float, P: float) -> Results:
		"""
		Gas dynamic viscosity estimate, at low pressure.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		Z_c = self._molecule.get_best("Z_c")
		molweight = self._molecule.molweight

		# databank dipole moment, else 0: no polar correction
		cas = self._molecule.cas
		found = dipole_moment(cas) if cas is not None else None
		mu_D = 0.0
		if isinstance(found, (int, float)) and math.isfinite(found):
			mu_D = float(found)
		else:
			self._note("no dipole moment: Lucas without the polar correction")

		# Lucas: complex for Z_c above 0.292 (ethylene glycol)
		found = Lucas_gas(T, T_c, P_c, Z_c, molweight, mu_D)
		lucas = positive(found)
		if lucas is not None:
			yield lucas, "LUCAS"
		else:
			self._note(f"Lucas gives no mu_g for Z_c = {Z_c:.3f}")

		# Yoon-Thodos: H2 and He have other coefficients
		if self._molecule.formula in ("H2", "He"):
			return
		value = positive(Yoon_Thodos(T, T_c, P_c, molweight))
		if value is not None:
			if lucas is None:
				self._note("mu_g by Yoon-Thodos, without a polar correction")
			yield value, "YOON_THODOS"

	def _calc_k_l(self, T: float, P: float) -> Results:
		"""
		Liquid thermal conductivity estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		T_nb = self._molecule.get_best("T_nb")
		molweight = self._molecule.molweight

		# Sato-Riedel needs T_nb below T_c
		if T_nb >= T_c:
			self._note(f"no k_l: T_nb {T_nb:.2f} K is not below T_c")
			return

		# Sato-Riedel
		value = positive(Sato_Riedel(T, molweight, T_nb, T_c))
		if value is not None:
			yield value, "SATO_RIEDEL"

		# Gharagheizi
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")
		value = positive(Gharagheizi_liquid(T, molweight, T_nb, P_c, omega))
		if value is not None:
			yield value, "GHARAGHEIZI"

	def _calc_k_g(self, T: float, P: float) -> Results:
		"""
		Gas thermal conductivity estimate, at low pressure.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		omega = self._molecule.get_best("omega")
		molweight = self._molecule.molweight

		# ideal-gas heat capacity and gas dynamic viscosity at the same T
		Cp_ig = self._first("Cp_ig", T, P)
		mu_g = self._first("mu_g", T, P)
		if Cp_ig is None or mu_g is None:
			return

		# Chung, on the ideal-gas Cv = Cp - R
		Cv_ig = Cp_ig[0] - R_GAS
		value = positive(Chung(T, molweight, T_c, omega, Cv_ig, mu_g[0]))
		if value is not None:
			yield value, "CHUNG"

		# modified Eucken
		value = positive(Eucken_modified(molweight, Cv_ig, mu_g[0]))
		if value is not None:
			yield value, "EUCKEN_MODIFIED"

	def _calc_sigma(self, T: float, P: float) -> Results:
		"""
		Surface tension estimate.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		T_nb = self._molecule.get_best("T_nb")

		# Sastri-Rao needs T_nb below T_c
		if T_nb >= T_c:
			self._note(f"no sigma: T_nb {T_nb:.2f} K is not below T_c")
			return

		# Sastri-Rao, with its own constants for acids and alcohols
		value = positive(Sastri_Rao(T, T_nb, T_c, P_c, self._molecule.chemical_type))
		if value is not None:
			yield value, "SASTRI_RAO"

	# helpers

	def _first(self, key: str, T: float, P: float) -> Result:
		"""
		Value of the first method that gives one, without the phase check.
		"""
		return next(getattr(self, f"_calc_{key}")(T, P), None)

	def _find_mu_low(self, T: float, P: float) -> Results:
		"""
		Liquid dynamic viscosity by the methods for low temperature.
		"""
		# best values from the table
		T_c = self._molecule.get_best("T_c")
		P_c = self._molecule.get_best("P_c")
		omega = self._molecule.get_best("omega")
		molweight = self._molecule.molweight

		# Joback, if it has dynamic viscosity groups
		jb = self._groups.joback
		if jb is not None and jb.sum_na is not None:
			value = positive(jb.viscosity_liquid(T).to("Pa*s").magnitude)
			if value is not None:
				yield value, "JOBACK"

		# Przedziecki-Sridhar, if T_m is known
		try:
			T_m = self._molecule.get_best("T_m")
		except ValueError:
			return

		at_T = self._first("v_ls", T, P)
		at_T_m = self._first("v_ls", T_m, P) if T_m < T_c else None
		if at_T is not None and at_T_m is not None:
			v_c = self._molecule.get_best("v_c")
			value = positive(Przedziecki_Sridhar(T_m, T_c, P_c, v_c, omega, molweight, at_T[0], at_T_m[0]))
			if value is not None:
				yield value, "PRZEDZIECKI_SRIDHAR"

	def clear_notes(self) -> list[str]:
		"""
		Return the remarks of calc so far, and start a new list.
		"""
		notes, self._notes = self._notes, []
		return notes

	def _note(self, text: str) -> None:
		"""
		Record a remark for the warning of add_estimate, once.
		"""
		if text not in self._notes:
			self._notes.append(text)
