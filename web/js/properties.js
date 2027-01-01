// Names for people. molprops has keys, SI units and equation ids; it has no readable names, so they are kept here.
// check() compares this list with the running molprops, so a key or a unit that changes there cannot go unnoticed.

import { hasEquation } from './equations.js';

// the T of a row unless the user gives one, K, and the P of the table, Pa
export const T_REF = 298.15,
	P_ATM = 101325;

// key: name, unit in molprops, engineering unit on screen, other names the search knows
export const PROPERTIES = {
	T_c: { name: "Critical temperature", si: "K", eng: "K", also: ["Tc", "critical temp"] },
	P_c: { name: "Critical pressure", si: "Pa", eng: "MPa", also: ["Pc"] },
	v_c: { name: "Critical molar volume", si: "m3/mol", eng: "cm³/mol", also: ["Vc", "critical volume"] },
	Z_c: { name: "Critical compressibility factor", si: "NONE", eng: "–", also: ["Zc"] },
	omega: { name: "Acentric factor", si: "NONE", eng: "–", also: ["ω", "acentricity"] },
	T_nb: { name: "Normal boiling point", si: "K", eng: "K", also: ["Tb", "Tbp", "boiling point", "boiling temperature", "NBP"] },
	T_m: { name: "Melting point", si: "K", eng: "K", also: ["Tm", "Tmp", "Tfus", "fusion point", "freezing point"] },
	P_sat: { name: "Vapour pressure", si: "Pa", eng: "kPa", also: ["Psat", "Pvap", "saturation pressure"] },
	Dh_ev: { name: "Enthalpy of evaporation", si: "J/mol", eng: "kJ/mol", also: ["Δh_ev", "Hvap", "Dhvap", "ΔHvap", "heat of vaporization", "latent heat"] },
	phi_sat: { name: "Saturated fugacity coefficient", si: "NONE", eng: "–", also: ["φ_sat", "saturated vapour fugacity coefficient"] },
	phi_l: { name: "Liquid fugacity coefficient", si: "NONE", eng: "–", also: ["φ_l"] },
	phi_v: { name: "Vapour fugacity coefficient", si: "NONE", eng: "–", also: ["φ_v", "phi_g", "gas fugacity coefficient"] },
	v_ls: { name: "Saturated liquid volume", si: "m3/mol", eng: "cm³/mol", also: ["Vs", "Vml sat"] },
	v_vs: { name: "Saturated vapour volume", si: "m3/mol", eng: "L/mol", also: [] },
	v_l: { name: "Compressed liquid volume", si: "m3/mol", eng: "cm³/mol", also: ["Vml", "liquid molar volume"] },
	v_v: { name: "Vapour volume", si: "m3/mol", eng: "cm³/mol", also: ["Vmg", "gas volume"] },
	rho_ls: { name: "Saturated liquid density", si: "kg/m3", eng: "kg/m³", also: ["ρ_ls"] },
	rho_vs: { name: "Saturated vapour density", si: "kg/m3", eng: "kg/m³", also: ["ρ_vs"] },
	rho_l: { name: "Compressed liquid density", si: "kg/m3", eng: "kg/m³", also: ["ρ_l", "liquid density"] },
	rho_v: { name: "Vapour density", si: "kg/m3", eng: "kg/m³", also: ["ρ_v", "rhog", "gas density"] },
	Dh0_f: { name: "IG enthalpy of formation", si: "J/mol", eng: "kJ/mol", also: ["ideal-gas enthalpy of formation", "Δh0_f", "Hfg", "Hf", "heat of formation"] },
	Dg0_f: { name: "IG Gibbs energy of formation", si: "J/mol", eng: "kJ/mol", also: ["ideal-gas Gibbs energy of formation", "Δg0_f", "Gfg", "Gf"] },
	Cp_ig: { name: "IG heat capacity", si: "J/(mol K)", eng: "J/(mol K)", also: ["ideal-gas heat capacity", "Cpig", "Cp0", "ideal gas cp"] },
	Cp_l: { name: "Liquid heat capacity", si: "J/(mol K)", eng: "J/(mol K)", also: ["Cpl"] },
	Cp_g: { name: "Real-gas heat capacity", si: "J/(mol K)", eng: "J/(mol K)", also: ["gas heat capacity"] },
	mu_l: { name: "Liquid dynamic viscosity", si: "Pa s", eng: "mPa s", also: ["μ_l", "mul", "liquid viscosity", "viscosity of the liquid"] },
	mu_g: { name: "Gas dynamic viscosity", si: "Pa s", eng: "µPa s", also: ["μ_g", "gas viscosity"] },
	k_l: { name: "Liquid thermal conductivity", si: "W/(m K)", eng: "W/(m K)", also: ["λ_l", "kl"] },
	k_g: { name: "Gas thermal conductivity", si: "W/(m K)", eng: "W/(m K)", also: ["λ_g", "kg"] },
	sigma: { name: "Surface tension", si: "N/m", eng: "mN/m", also: ["σ", "surface tension"] }
};

export const SECTIONS = [
	{ title: "1 · Critical properties", keys: ["T_c", "P_c", "v_c", "Z_c", "omega"] },
	{ title: "2 · Vapour-liquid equilibrium", keys: ["T_nb", "T_m", "P_sat", "Dh_ev", "phi_sat", "phi_l", "phi_v"] },
	{ title: "3 · Volumetric properties", keys: ["v_ls", "v_vs", "v_l", "v_v", "rho_ls", "rho_vs", "rho_l", "rho_v"] },
	{ title: "4 · Thermochemical properties", keys: ["Dh0_f", "Dg0_f", "Cp_ig", "Cp_l", "Cp_g"] },
	{ title: "5 · Transport properties", keys: ["mu_l", "mu_g", "k_l", "k_g", "sigma"] }
];

// labels of the Est Method column: a search for one gets an answer, not an empty list
export const METHODS = [
	"ABDULELAH_GANI",
	"AMBROSE_WALTON",
	"CHEN+WATSON",
	"CHUNG",
	"COSTALD",
	"DADGOSTAR_SHAW",
	"DEFINITION",
	"EUCKEN_MODIFIED",
	"GHARAGHEIZI",
	"IDEAL_GAS",
	"INVERSE_V",
	"JOBACK",
	"JOBACK+WATSON",
	"JOBACK_TNB",
	"LASTOVKA_SHAW",
	"LEE_KESLER",
	"LETSOU_STIEL",
	"LUCAS",
	"MONATOMIC",
	"PENG_ROBINSON",
	"PERFECT_GAS",
	"PRZEDZIECKI_SRIDHAR",
	"RACKETT",
	"RIEDEL+WATSON",
	"RIEDEL_PLANK_MILLER",
	"RIGID_ROTOR",
	"ROWLINSON_POLING",
	"SASTRI_RAO",
	"SATO_RIEDEL",
	"VETERE+WATSON",
	"YAMADA_GUNN",
	"YOON_THODOS"
];

export function check(meta) {
	const theirs = meta.properties,
		wrong = [];
	if (meta.T_ref !== T_REF) wrong.push(`T_REF is ${meta.T_ref} K, not ${T_REF}`);
	if (meta.P_atm !== P_ATM) wrong.push(`P_ATM is ${meta.P_atm} Pa, not ${P_ATM}`);
	for (const key of Object.keys(theirs)) {
		if (!PROPERTIES[key]) wrong.push(`${key} has no name`);
		else if (PROPERTIES[key].si !== theirs[key].unit)
			wrong.push(`${key} is in ${theirs[key].unit}, not ${PROPERTIES[key].si}`);
		for (const source of theirs[key].sources)
			if (!hasEquation(source.equation)) wrong.push(`${source.equation} has no equation`);
	}
	for (const key of Object.keys(PROPERTIES)) if (!theirs[key]) wrong.push(`${key} is not in molprops`);
	return wrong;
}

// ---- search by any name
// one spelling for every way to write a name: case, separators, vapour or vapor
export function norm(s) {
	return String(s)
		.normalize('NFC')
		.toLowerCase()
		.replace(/[\s_\-.,()]/g, '')
		.replace(/μ|µ/g, 'μ')
		.replace(/vapour/g, 'vapor');
}

// a molprops key always wins over a name used elsewhere (rhol and Cpg are other things in chemicals)
const NAMES = {},
	LABELS = {};
for (const key of Object.keys(PROPERTIES)) NAMES[norm(key)] = key;
for (const [key, p] of Object.entries(PROPERTIES))
	for (const name of [p.name, ...p.also]) if (!NAMES[norm(name)]) NAMES[norm(name)] = key;
for (const label of METHODS) LABELS[norm(label)] = label;

// properties without an input value that match; an exact name gives that one alone, or why there is none
export function candidates(text, taken) {
	const n = norm(text),
		free = Object.keys(PROPERTIES).filter((key) => !taken.includes(key)),
		hit = NAMES[n];
	const already = (keys) => ({ list: [], why: `${keys} is already in your input data: change it there.` });
	if (!n) return { list: free };
	if (hit) return taken.includes(hit) ? already(hit) : { list: [hit] };
	const has = (key) => [key, PROPERTIES[key].name, ...PROPERTIES[key].also].some((name) => norm(name).includes(n));
	const list = free.filter(has),
		held = taken.filter(has);
	if (list.length) return { list };
	if (LABELS[n]) return { list: [], why: `${LABELS[n]} is an estimation method, not a property.` };
	return held.length ? already(held.join(', ')) : { list: [], why: 'No property matches this name.' };
}
