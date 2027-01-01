// The equations of the databank sources: name, description and LaTeX, for the popup of the Fitting page.

const tex = String.raw;
const SYMBOLS = {
	P_sat: tex`P_{sat}`, Dh_ev: tex`\Delta h_{ev}`, v_ls: tex`v_{ls}`, rho_ls: tex`\rho_{ls}`, Cp_ig: tex`C_p^{ig}`, Cp_l: tex`C_{p,l}`,
	mu_l: tex`\mu_l`, mu_g: tex`\mu_g`, k_l: tex`k_l`, k_g: tex`k_g`, sigma: tex`\sigma`
};
const TAU = tex`\tau = 1 - \frac{T}{T_c}`,
	TR = tex`T_r = \frac{T}{T_c}`;
const poly = (y, [a, b, c, d, e]) => tex`${y} = ${a} + ${b} T + ${c} T^{2} + ${d} T^{3} + ${e} T^{4}`;
const LETTERS = ['A', 'B', 'C', 'D', 'E'],
	NUMBERS = ['C_1', 'C_2', 'C_3', 'C_4', 'C_5'];
// an equation written for the liquid volume, after its density when that is the property
const volume = (key, v) => [...(key === 'rho_ls' ? [tex`\rho_{ls} = \frac{M/1000}{v_{ls}}`] : []), tex`v_{ls} = ${v}`];

// id: name, description, LaTeX of the equation and of what it needs, for the symbol y of a property
const EQUATIONS = {
	"dippr.EQ101": [
		"DIPPR 101",
		tex`An Antoine-type equation extended to five coefficients. $C_1 + C_2/T$ gives the main trend, a straight line in $1/T$; the terms in $\ln T$ and $T^{C_5}$ add the curvature needed over a wide temperature range.`,
		(y) => [tex`\ln ${y} = C_1 + \frac{C_2}{T} + C_3 \ln T + C_4 T^{C_5}`]
	],
	"vapor_pressure.Wagner_original": [
		"Wagner",
		tex`The Wagner equation in its 3-6 form, named after the last two exponents. The logarithm of the reduced pressure is a series in $\tau$, the distance from the critical point, so the curve always ends at the critical pressure $P_c$ at the critical temperature $T_c$.`,
		(y) => [
			tex`\ln \frac{${y}}{P_c} = \frac{A \tau + B \tau^{1.5} + C \tau^{3} + D \tau^{6}}{T_r}`,
			TR,
			tex`\tau = 1 - T_r`
		]
	],
	"vapor_pressure.Wagner": [
		"Wagner 2.5–5",
		tex`The Wagner equation in its 2.5-5 form, named after the last two exponents. The logarithm of the reduced pressure is a series in $\tau$, the distance from the critical point, so the curve always ends at the critical pressure $P_c$ at the critical temperature $T_c$.`,
		(y) => [
			tex`\ln \frac{${y}}{P_c} = \frac{A \tau + B \tau^{1.5} + C \tau^{2.5} + D \tau^{5}}{T_r}`,
			TR,
			tex`\tau = 1 - T_r`
		]
	],
	"equations.Antoine_10": [
		"Antoine, log 10",
		tex`The three-coefficient Antoine equation, written with the base-10 logarithm. $A$ sets the level, $B$ the slope against temperature, and $C$ shifts the temperature: with $C = 0$ it is a straight line in $1/T$.`,
		(y) => [tex`\log_{10} ${y} = A - \frac{B}{T + C}`]
	],
	"vapor_pressure.Antoine": [
		"Antoine, log e",
		tex`The three-coefficient Antoine equation, written with the natural logarithm. $A$ sets the level, $B$ the slope against temperature, and $C$ shifts the temperature: with $C = 0$ it is a straight line in $1/T$.`,
		(y) => [tex`\ln ${y} = A - \frac{B}{T + C}`]
	],
	"dippr.EQ106": [
		"DIPPR 106",
		tex`A power law in the distance from the critical temperature $T_c$, where the property goes to zero. The first coefficient sets the size; the exponent is a polynomial in the reduced temperature $T_r$ and sets the shape of the curve.`,
		(y, key) => [
			key === 'sigma'
				? tex`${y} = A \left(1 - T_r\right)^{B + C T_r + D T_r^{2} + E T_r^{3}}`
				: tex`${y} = C_1 \left(1 - T_r\right)^{C_2 + C_3 T_r + C_4 T_r^{2}}`,
			TR
		]
	],
	"phase_change.PPDS12": [
		"PPDS12",
		tex`A series of five powers of $\tau$, the distance from the critical point, multiplied by $R T_c$ so that the coefficients have no units. Every term vanishes at the critical temperature $T_c$, where the liquid and the vapour become the same.`,
		(y) => [tex`${y} = R T_c \left(A \tau^{1/3} + B \tau^{2/3} + C \tau + D \tau^{2} + E \tau^{6}\right)`, TAU]
	],
	"dippr.EQ105": [
		"DIPPR 105",
		tex`A Rackett-type equation with four coefficients. $C_3$ is the critical temperature, where the inner power vanishes and the molar density is $C_1/C_2$; $C_2$ and the exponent $C_4$ set how fast the liquid becomes denser as it cools.`,
		(y, key) => [
			key === 'v_ls'
				? tex`${y} = \frac{C_2^{1 + \left(1 - T/C_3\right)^{C_4}}}{C_1}`
				: tex`${y} = \frac{M}{1000}\,\frac{C_1}{C_2^{1 + \left(1 - T/C_3\right)^{C_4}}}`
		]
	],
	"equations.rho_VDI_PPDS": [
		"VDI PPDS density",
		tex`The mass density as the critical density $\rho_c$ plus four powers of $\tau$, the distance from the critical point. At the critical temperature $T_c$ every power vanishes and only $\rho_c$ is left.`,
		(y, key) => {
			const rho = tex`\rho_c + A \tau^{0.35} + B \tau^{2/3} + C \tau + D \tau^{4/3}`;
			return [key === 'v_ls' ? tex`${y} = \frac{M/1000}{${rho}}` : tex`${y} = ${rho}`, TAU];
		}
	],
	"equations.rho_SNM0": [
		"Mchaweh–Moshfeghian",
		tex`A corresponding-states equation built on the critical volume $V_c$ and a series $S$ in $\tau$. Here $\tau$ is measured with $\alpha$, the temperature function of the Soave-Redlich-Kwong equation of state, which depends on the acentric factor $\omega$. The coefficient $\delta_{SRK}$ adjusts the result to one compound.`,
		(y, key) => [
			...volume(key, tex`\frac{V_c}{S \left(1 + \delta_{SRK} \left(\alpha - 1\right)^{1/3}\right)}`),
			tex`S = 1 + 1.169 \tau^{1/3} + 1.818 \tau^{2/3} - 2.658 \tau + 2.161 \tau^{4/3}`,
			tex`\tau = 1 - \frac{T_r}{\alpha}`,
			tex`\alpha = \left(1 + m \left(1 - \sqrt{T_r}\right)\right)^{2}`,
			tex`m = 0.480 + 1.574 \omega - 0.176 \omega^{2}`,
			TR
		]
	],
	"equations.rho_COSTALD": [
		"COSTALD",
		tex`The corresponding-states equation of Hankinson and Thomson. $V_0$ is a function of the reduced temperature $T_r$ common to all compounds, and $V_\delta$ corrects it for the shape of the molecule. The two coefficients belong to the compound: the characteristic volume $V^{*}$ (the column Vchar) and the acentric factor $\omega_{SRK}$.`,
		(y, key) => [
			...volume(key, tex`V^{*} V_0 \left(1 - \omega_{SRK} V_\delta\right)`),
			tex`V_0 = 1 - 1.52816 \tau^{1/3} + 1.43907 \tau^{2/3} - 0.81446 \tau + 0.190454 \tau^{4/3}`,
			tex`V_\delta = \frac{-0.296123 + 0.386914 T_r - 0.0427258 T_r^{2} - 0.0480645 T_r^{3}}{T_r - 1.00001}`,
			TR,
			tex`\tau = 1 - T_r`
		]
	],
	"equations.rho_Rackett": [
		"Rackett",
		tex`The volume of a saturated liquid from its critical temperature $T_c$, its critical pressure $P_c$ and one coefficient, $Z_{RA}$, which takes the place of the critical compressibility factor. $Z_{RA}$ is raised to a power that grows as the liquid cools, so the volume shrinks.`,
		(y, key) => [...volume(key, tex`\frac{R T_c}{P_c} Z_{RA}^{1 + \left(1 - T_r\right)^{2/7}}`), TR]
	],
	"heat_capacity.Poling": [
		"Poling",
		tex`A fourth-degree polynomial in temperature for the heat capacity divided by the gas constant. $a_0$ is the value the curve would have at 0 K, and the other terms add its rise and curvature.`,
		(y) => [poly(tex`\frac{${y}}{R}`, ['a_0', 'a_1', 'a_2', 'a_3', 'a_4'])]
	],
	"dippr.EQ100": [
		"DIPPR 100",
		tex`A fourth-degree polynomial in temperature. The first coefficient is the value the curve would have at 0 K, the second its slope there, and the higher powers add curvature.`,
		(y, key, source) => {
			if (key === 'Cp_l') return [tex`${y} = \frac{A + B T + C T^{2} + D T^{3} + E T^{4}}{1000}`];
			return [poly(y, key === 'k_l' && source === 'PERRY' ? NUMBERS : LETTERS)];
		}
	],
	"viscosity.PPDS9": [
		"PPDS9",
		tex`An exponential of two powers of $z$, a ratio of temperature differences. $E$ sets the size of the dynamic viscosity; $C$ and $D$ are temperatures: at $T = C$ the exponent is zero and the dynamic viscosity is $E$, while towards $T = D$ the ratio $z$ grows without limit.`,
		(y) => [tex`${y} = E \exp\left(A z^{1/3} + B z^{4/3}\right)`, tex`z = \frac{C - T}{T - D}`]
	],
	"viscosity.Viswanath_Natarajan_3": [
		"Viswanath–Natarajan 3",
		tex`A three-coefficient equation of the Antoine type for the base-10 logarithm of the dynamic viscosity. $A$ sets the level, $B$ the slope against temperature, and $C$ shifts the temperature.`,
		(y) => [tex`\log_{10} ${y} = A + \frac{B}{C - T}`]
	],
	"equations.mu_VN2": [
		"Viswanath–Natarajan 2",
		tex`A two-coefficient equation of the Andrade type: the base-10 logarithm of the dynamic viscosity is a straight line in $1/T$, with intercept $A$ and slope $B$.`,
		(y) => [tex`\log_{10} ${y} = A + \frac{B}{T}`]
	],
	"dippr.EQ102": [
		"DIPPR 102",
		tex`A power law in temperature, $C_1 T^{C_2}$, divided by a correction in $1/T$. The correction fades as the temperature rises, so it matters most at low temperature.`,
		(y) => [tex`${y} = \frac{C_1 T^{C_2}}{1 + \frac{C_3}{T} + \frac{C_4}{T^{2}}}`]
	],
	"interface.REFPROP_sigma": [
		"REFPROP",
		tex`A sum of up to three power laws in $\tau$, the distance from the critical point. Each term has its own size $\sigma_j$ and exponent $n_j$, and the surface tension goes to zero at the critical temperature $T_c$. Terms that are not needed are zero.`,
		(y) => [tex`${y} = \sigma_0 \tau^{n_0} + \sigma_1 \tau^{n_1} + \sigma_2 \tau^{n_2}`, TAU]
	],
	"interface.Somayajulu": [
		"Somayajulu",
		tex`Three powers of $\tau$, the distance from the critical point, with fixed exponents one unit apart. The surface tension goes to zero at the critical temperature $T_c$. The coefficients are in mN/m, hence the division by 1000.`,
		(y) => [tex`${y} = \frac{A \tau^{5/4} + B \tau^{9/4} + C \tau^{13/4}}{1000}`, TAU]
	],
	"interface.Jasper": [
		"Jasper",
		tex`A straight line in the temperature in degrees Celsius: $a$ is the surface tension at 0 °C and $b$ its decrease per degree. The coefficients are in mN/m, hence the division by 1000.`,
		(y) => [tex`${y} = \frac{a - b \left(T - 273.15\right)}{1000}`]
	]
};

export const equationName = (id) => (EQUATIONS[id] || [id])[0];
// what to write after the name of a source: its equation, or nothing when both have the same name
export const equationNote = (source, id, write) =>
	source.toLowerCase() === equationName(id).toLowerCase() ? '' : write(equationName(id));
export const hasEquation = (id) => id in EQUATIONS;

// the equation of a source for the popup: text is markdown, list has the LaTeX of each equation; si is the unit of the property
export function describe(key, source, id, si) {
	const [name, about, write] = EQUATIONS[id],
		y = SYMBOLS[key],
		list = write(y, key, source),
		all = list.join(' ');
	const unit = id === 'viscosity.Viswanath_Natarajan_3' ? 'cP' : si;
	const where = [`$T$ is in K`, `$${y}$ in ${unit}`];
	if (/\bM\b/.test(all)) where.push('the molar mass $M$ in g/mol');
	if (/\bR\b/.test(all)) where.push('the gas constant $R$ in J/(mol K)');
	return { name, text: `${about} ${where.slice(0, -1).join(', ')} and ${where[where.length - 1]}.`, list };
}
