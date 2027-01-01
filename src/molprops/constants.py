__all__ = [
	"CONSISTENCY",
	"FAMILIES",
	"FIT_MAX_DEV",
	"MISSING",
	"MU_L_BLEND",
	"P_ATM",
	"PHASES",
	"PROGRAM",
	"R_GAS",
	"REFINED",
	"STANDARD_STATE",
	"T_C_MIN",
	"T_REF",
	"VERSION",
]

VERSION: str = "0.1.0"  # single source: pyproject.toml reads it
PROGRAM: str = f"molprops v{VERSION}"  # printed in the logs

R_GAS: float = 8.31446261815324  # J/(mol K)
T_REF: float = 298.15  # K
P_ATM: float = 101325.0  # Pa

# below any critical temperature, K: helium has the lowest, 5.2 K, or 3.3 K for helium-3
T_C_MIN: float = 3.0

# families with a stricter pattern than in thermo, where any OH makes an alcohol and any ether is an ester
FAMILIES: dict[str, str] = {
	"alcohol": "[CX4][OX2H1]",
	"ester": "[#6X3;H1,$([#6X3][#6])](=O)[#8X2H0][#6;!$([#6]=O)]",
	"ether": "[OD2]([#6;!$([#6]=O)])[#6;!$([#6]=O)]",
}

# standard-state scalars, always at T_REF
STANDARD_STATE: tuple[str, ...] = ("Dh0_f", "Dg0_f")

# rows that exist only in one phase at (T, P): no value elsewhere
PHASES: dict[str, str] = {
	**dict.fromkeys(("P_sat", "Dh_ev", "v_ls", "v_vs", "rho_ls", "rho_vs", "phi_sat"), "saturation"),
	**dict.fromkeys(("v_l", "rho_l", "Cp_l", "mu_l", "k_l", "sigma"), "liquid"),
	**dict.fromkeys(("v_v", "rho_v", "Cp_g", "mu_g", "k_g"), "vapour"),
}

# placeholder for a missing value in the printed table
MISSING: str = "***"

# databank estimates refined by molprops: Est Data first
REFINED: dict[str, tuple[str, ...]] = {
	"JOBACK": ("JOBACK_TNB",),
}

# T_r window of the liquid dynamic viscosity blend into Letsou-Stiel
MU_L_BLEND: tuple[float, float] = (0.70, 0.76)

# pairs (a, b) of measured values where a above b gives a DataWarning
CONSISTENCY: tuple[tuple[str, str], ...] = (
	("T_m", "T_c"),
	("T_m", "T_nb"),
	("T_nb", "T_c"),
	("v_ls", "v_vs"),
	("v_l", "v_v"),
)

# largest relative deviation of a fit before a FitWarning
FIT_MAX_DEV: float = 0.05
