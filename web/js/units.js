// Units on screen. molprops always works in SI: a value is converted when it is typed and when it is shown.
import { P_ATM, PROPERTIES } from './properties.js';

export const UNITS = {
	'K': [
		['K', 1],
		['°C', 1],
		['°F', 1]
	],
	'Pa': [
		['Pa', 1],
		['kPa', 1e3],
		['MPa', 1e6],
		['bar', 1e5],
		['atm', P_ATM]
	],
	'm3/mol': [
		['m³/mol', 1],
		['cm³/mol', 1e-6],
		['L/mol', 1e-3]
	],
	'J/mol': [
		['J/mol', 1],
		['kJ/mol', 1e3],
		['kcal/mol', 4184]
	],
	'kg/m3': [
		['kg/m³', 1],
		['g/cm³', 1e3],
		['lb/ft³', 16.018463]
	],
	'J/(mol K)': [
		['J/(mol K)', 1],
		['cal/(mol K)', 4.184]
	],
	'Pa s': [
		['Pa s', 1],
		['mPa s', 1e-3],
		['µPa s', 1e-6],
		['cP', 1e-3]
	],
	'W/(m K)': [
		['W/(m K)', 1],
		['mW/(m K)', 1e-3]
	],
	'N/m': [
		['N/m', 1],
		['mN/m', 1e-3]
	],
	'NONE': []
};

export const unitsOf = (key) => UNITS[PROPERTIES[key].si].map((pair) => pair[0]);
export const hasUnit = (key) => PROPERTIES[key].si !== 'NONE';
export const factor = (key, unit) => (UNITS[PROPERTIES[key].si].find((pair) => pair[0] === unit) || [unit, 1])[1];
export function unitOf(key, { preset, units }) {
	return hasUnit(key) ? units[key] || (preset === 'si' ? unitsOf(key)[0] : PROPERTIES[key].eng) : '–';
}

export function toUnit(x, key, unit) {
	if (x === null || x === undefined) return null;
	if (unit === '°C') return x - 273.15;
	if (unit === '°F') return ((x - 273.15) * 9) / 5 + 32;
	return hasUnit(key) ? x / factor(key, unit) : x;
}

export function fmt(x) {
	if (x === null || x === undefined || !isFinite(x)) return '—';
	const a = Math.abs(x);
	let s;
	if (a !== 0 && (a >= 1e5 || a < 1e-3)) {
		const [m, e] = x.toExponential(3).split('e');
		s = m + 'e' + String(Number(e));
	} else s = String(Number(x.toPrecision(5)));
	return s.replace('-', '−');
}

// what a field may hold while typing. A decimal comma counts as a point; with both signs, the last one is the
// decimal (1,000.5 and 1.000,5)
function decimal(s) {
	const t = String(s),
		i = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
	return t.includes(',')
		? t.slice(0, i).replace(t.includes('.') ? /[.,]/g : /,/g, t.includes('.') ? '' : '.') + '.' + t.slice(i + 1)
		: t;
}
export function onlyNum(s) {
	return decimal(s)
		.replace(/−/g, '-')
		.replace(/[^0-9.eE+-]/g, '');
}
// keep the field and the state in step, so a rejected character never shows
export function clean(event, filter) {
	const v = filter(event.target.value);
	if (v !== event.target.value) event.target.value = v;
	return v;
}

// the acentric factor, enthalpies and Gibbs energies may be zero or negative; every other value must be above 0
const SIGNED = ['omega', 'Dh_ev', 'Dh0_f', 'Dg0_f'];

// the SI value of a field, or the reason why it has none
export function readValue(key, text, unit) {
	const t = String(text).trim();
	if (!t) return { err: 'Enter a value.' };
	const n = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? Number(t) : NaN;
	if (isNaN(n)) return { err: 'Not a number.' };
	if (!isFinite(n)) return { err: 'Too large: enter a finite number.' };
	const raw =
		unit === '°C'
			? n + 273.15
			: unit === '°F'
				? ((n - 32) * 5) / 9 + 273.15
				: hasUnit(key)
					? n * factor(key, unit)
					: n;
	const si = Number(raw.toPrecision(12));
	if (!SIGNED.includes(key) && !(si > 0))
		return { err: PROPERTIES[key].si === 'K' ? 'Must be above 0 K.' : 'Must be above 0.' };
	return { si };
}
// a temperature in K, by the same rules
export const readT = (text) => readValue('T_c', text, 'K');
