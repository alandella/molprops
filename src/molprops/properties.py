__all__ = [
	"PROPERTIES",
	"Property",
	"Source",
	"check_key",
	"get_sources",
]

from typing import Literal, NamedTuple

from .errors import InputError


class Source(NamedTuple):
	"""
	A databank table of a property and how to evaluate it.
	"""

	name: str
	table: str
	equation: str | None
	columns: tuple[str, ...]
	factor: float
	bounds: tuple[str, str] | str | None = None


class Property(NamedTuple):
	"""
	Unit, kind and databank sources of a property.
	"""

	unit: str
	need: Literal["scalar", "point"]
	where: str | list[Source] | None


# key -> unit, scalar or point, databank sources; see docs
PROPERTIES: dict[str, Property] = {
	# critical properties
	"T_c": Property("K", "scalar", "Tc"),
	"P_c": Property("Pa", "scalar", "Pc"),
	"v_c": Property("m3/mol", "scalar", "Vc"),
	"Z_c": Property("NONE", "scalar", "Zc"),
	"omega": Property("NONE", "scalar", "omega"),
	# vapor liquid equilibrium
	"T_nb": Property("K", "scalar", "Tb"),
	"T_m": Property("K", "scalar", "Tm"),
	"P_sat": Property(
		"Pa",
		"point",
		[
			Source(
				"PERRY",
				"vapor_pressure.Psat_data_Perrys2_8",
				"dippr.EQ101",
				("C1", "C2", "C3", "C4", "C5"),
				1.0,
			),
			Source(
				"WAGNER_MCGARRY",
				"vapor_pressure.Psat_data_WagnerMcGarry",
				"vapor_pressure.Wagner_original",
				("Tc", "Pc", "A", "B", "C", "D"),
				1.0,
			),
			Source(
				"WAGNER_POLING",
				"vapor_pressure.Psat_data_WagnerPoling",
				"vapor_pressure.Wagner",
				("Tc", "Pc", "A", "B", "C", "D"),
				1.0,
				("Tmin|0.1*Tmax", "Tmax"),
			),
			Source(
				"ANTOINE_EXTENDED",
				"vapor_pressure.Psat_data_AntoineExtended",
				"vapor_pressure.TRC_Antoine_extended",
				("Tc", "to", "A", "B", "C", "n", "E", "F"),
				1.0,
			),
			Source(
				"VDI_PPDS",
				"vapor_pressure.Psat_data_VDI_PPDS_3",
				"vapor_pressure.Wagner",
				("Tc", "Pc", "A", "B", "C", "D"),
				1.0,
				("Tm", "Tc"),
			),
			Source(
				"ANTOINE_POLING",
				"vapor_pressure.Psat_data_AntoinePoling",
				"equations.Antoine_10",
				("A", "B", "C"),
				1.0,
			),
			Source(
				"LANDOLT",
				"vapor_pressure.Psat_data_Landolt_Antoine",
				"vapor_pressure.Antoine",
				("A", "B", "C"),
				1.0,
			),
		],
	),
	"Dh_ev": Property(
		"J/mol",
		"point",
		[
			Source(
				"PERRY",
				"phase_change.phase_change_data_Perrys2_150",
				"dippr.EQ106",
				("Tc", "C1", "C2", "C3", "C4"),
				1.0,
			),
			Source(
				"VDI_PPDS",
				"phase_change.phase_change_data_VDI_PPDS_4",
				"phase_change.PPDS12",
				("Tc", "A", "B", "C", "D", "E"),
				1.0,
				("0.1*Tc", "Tc"),
			),
			# one constant C of a correlation; Tc from the databank
			Source(
				"ALIBAKHSHI",
				"phase_change.phase_change_data_Alibakhshi_Cs",
				"phase_change.Alibakhshi",
				("Tc", "C"),
				1.0,
				("0.3*Tc", "Tc-100"),
			),
			Source("CRC", "phase_change.Hvap_data_CRC", None, ("Hvap298",), 1.0),
			Source("GHARAGHEIZI", "phase_change.Hvap_data_Gharagheizi", None, ("Hvap298",), 1.0),
		],
	),
	"phi_sat": Property("NONE", "point", None),
	"phi_l": Property("NONE", "point", None),
	"phi_v": Property("NONE", "point", None),
	# volumetric properties
	"v_ls": Property("m3/mol", "point", None),
	"v_vs": Property("m3/mol", "point", None),
	"v_l": Property("m3/mol", "point", None),
	"v_v": Property("m3/mol", "point", None),
	# this table is in mol/m3: add_dbdata converts it to rho_ls and v_ls
	"rho_ls": Property(
		"kg/m3",
		"point",
		[
			Source(
				"PERRY",
				"volume.rho_data_Perry_8E_105_l",
				"dippr.EQ105",
				("C1", "C2", "C3", "C4"),
				1.0,
			),
			Source(
				"VDI_PPDS",
				"volume.rho_data_VDI_PPDS_2",
				"equations.rho_VDI_PPDS",
				("Tc", "rhoc", "A", "B", "C", "D", "MW"),
				1.0,
				("0.3*Tc", "Tc"),
			),
			# correlation parameters; Tc, Pc, Vc, omega from the databank
			Source(
				"SNM0",
				"volume.rho_data_SNM0",
				"equations.rho_SNM0",
				("Tc", "Vc", "omega", "delta_SRK"),
				1.0,
				("0", "Tc"),
			),
			Source(
				"COSTALD",
				"volume.rho_data_COSTALD",
				"equations.rho_COSTALD",
				("Tc", "Vchar", "omega_SRK"),
				1.0,
				("0", "Tc"),
			),
			Source(
				"RACKETT",
				"volume.rho_data_COSTALD",
				"equations.rho_Rackett",
				("Tc", "Pc", "Z_RA"),
				1.0,
				("0", "Tc"),
			),
		],
	),
	"rho_vs": Property("kg/m3", "point", None),
	"rho_l": Property("kg/m3", "point", None),
	"rho_v": Property("kg/m3", "point", None),
	# thermochemical properties
	"Dh0_f": Property("J/mol", "scalar", "Hfg"),
	"Dg0_f": Property(
		"J/mol",
		"scalar",
		[
			Source("CRC", "heat_capacity.CRC_standard_data", None, ("Gfg",), 1.0),
		],
	),
	"Cp_ig": Property(
		"J/(mol K)",
		"point",
		[
			Source(
				"TRC",
				"heat_capacity.TRC_gas_data",
				"heat_capacity.TRCCp",
				("a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7"),
				1.0,
			),
			Source(
				"POLING",
				"heat_capacity.Cp_data_Poling",
				"heat_capacity.Poling",
				("a0", "a1", "a2", "a3", "a4"),
				1.0,
			),
			Source("CRC", "heat_capacity.CRC_standard_data", None, ("Cpg",), 1.0),
		],
	),
	"Cp_l": Property(
		"J/(mol K)",
		"point",
		[
			Source(
				"PERRY",
				"heat_capacity.Cp_data_Perry_Table_153_100",
				"dippr.EQ100",
				("A", "B", "C", "D", "E"),
				0.001,
			),
			# piecewise splines, read by zabransky_value in databank
			Source(
				"ZABRANSKY",
				"heat_capacity.zabransky_dicts",
				"ZABRANSKY",
				(),
				1.0,
			),
			Source(
				"CRC",
				"heat_capacity.CRC_standard_data",
				None,
				("Cpl",),
				1.0,
			),
		],
	),
	"Cp_g": Property("J/(mol K)", "point", None),
	# transport properties
	"mu_l": Property(
		"Pa s",
		"point",
		[
			Source(
				"PERRY",
				"viscosity.mu_data_Perrys_8E_2_313",
				"dippr.EQ101",
				("C1", "C2", "C3", "C4", "C5"),
				1.0,
			),
			Source(
				"VDI_PPDS",
				"viscosity.mu_data_VDI_PPDS_7",
				"viscosity.PPDS9",
				("A", "B", "C", "D", "E"),
				1.0,
				"equations.PPDS9_range",
			),
			Source(
				"DUTT_PRASAD",
				"viscosity.mu_data_Dutt_Prasad",
				"viscosity.Viswanath_Natarajan_3",
				("A", "B", "C"),
				0.001,
			),
			Source(
				"VN3",
				"viscosity.mu_data_VN3",
				"viscosity.Viswanath_Natarajan_3",
				("A", "B", "C"),
				0.001,
			),
			Source(
				"VN2",
				"viscosity.mu_data_VN2",
				"equations.mu_VN2",
				("A", "B"),
				1.0,
			),
		],
	),
	"mu_g": Property(
		"Pa s",
		"point",
		[
			Source(
				"PERRY",
				"viscosity.mu_data_Perrys_8E_2_312",
				"dippr.EQ102",
				("C1", "C2", "C3", "C4"),
				1.0,
			),
			# no range in the table: the limits of thermo
			Source(
				"VDI_PPDS",
				"viscosity.mu_data_VDI_PPDS_8",
				"dippr.EQ100",
				("A", "B", "C", "D", "E"),
				1.0,
				("0.001", "10000"),
			),
		],
	),
	"k_l": Property(
		"W/(m K)",
		"point",
		[
			Source(
				"PERRY",
				"thermal_conductivity.k_data_Perrys_8E_2_315",
				"dippr.EQ100",
				("C1", "C2", "C3", "C4", "C5"),
				1.0,
			),
			# no range in the table: up to the databank Tc, the liquid
			Source(
				"VDI_PPDS",
				"thermal_conductivity.k_data_VDI_PPDS_9",
				"dippr.EQ100",
				("A", "B", "C", "D", "E"),
				1.0,
				("0.001", "Tc"),
			),
		],
	),
	"k_g": Property(
		"W/(m K)",
		"point",
		[
			Source(
				"PERRY",
				"thermal_conductivity.k_data_Perrys_8E_2_314",
				"dippr.EQ102",
				("C1", "C2", "C3", "C4"),
				1.0,
			),
			# no range in the table: the limits of thermo
			Source(
				"VDI_PPDS",
				"thermal_conductivity.k_data_VDI_PPDS_10",
				"dippr.EQ100",
				("A", "B", "C", "D", "E"),
				1.0,
				("0.001", "10000"),
			),
		],
	),
	"sigma": Property(
		"N/m",
		"point",
		[
			Source(
				"MULERO",
				"interface.sigma_data_Mulero_Cachadina",
				"interface.REFPROP_sigma",
				("Tc", "sigma0", "n0", "sigma1", "n1", "sigma2", "n2"),
				1.0,
			),
			Source(
				"SOMAYAJULU2",
				"interface.sigma_data_Somayajulu2",
				"interface.Somayajulu",
				("Tc", "A", "B", "C"),
				1.0,
				("Tt", "Tc"),
			),
			Source(
				"VDI_PPDS",
				"interface.sigma_data_VDI_PPDS_11",
				"dippr.EQ106",
				("Tc", "A", "B", "C", "D", "E"),
				1.0,
				("Tm", "Tc"),
			),
			Source(
				"JASPER",
				"interface.sigma_data_Jasper_Lange",
				"interface.Jasper",
				("a", "b"),
				1.0,
			),
		],
	),
}


def check_key(key: str, allow_all: bool = False) -> None:
	"""
	Raise InputError for a key that is not in PROPERTIES.
	"""
	if key in PROPERTIES or (allow_all and key == "all"):
		return

	known = ", ".join(PROPERTIES)
	options = f'"all" or one of: {known}' if allow_all else f"one of: {known}"
	raise InputError(f"Unknown key {key!r}. Use {options}")


def get_sources(key: str) -> str | list[Source] | None:
	"""
	Databank sources of a property; v_ls uses the rho_ls tables.
	"""
	return PROPERTIES["rho_ls" if key == "v_ls" else key].where
