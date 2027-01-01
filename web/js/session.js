// The state every view shares: the inputs of the user, and what molprops answered to them.
// The inputs are kept once, here; the table, the code and the fits all read them.
import { T_REF } from './properties.js';
import { readValue } from './units.js';

// what belongs to one molecule
const blank = () => ({
	name: '',
	smiles: '',
	data: {}, // { key: { v: text as typed, u: unit } }
	T: {}, // { key: T of the row, K }, only where it is not 298.15 K
	pick: {}, // { key: the Est Method chosen on the page }, only where it is not that of molprops
	db: false,
	est: false, // asked for the databank, for the estimates
	result: null,
	error: null,
	svg: ''
});

// the fields of the active molecule are here, those of the others in the list
export const session = {
	boot: { phase: 'idle' },
	meta: null,
	version: '',
	...blank(),
	preset: 'eng',
	units: {},
	busy: false,
	serial: 0,
	list: [],
	id: null, // every molecule, by id; null without one
	shown: 0, // another number after each switch: the views start again
	undo: null // { gone: the molecule removed last, i: its place }
};

const listeners = new Set();
export function subscribe(call) {
	listeners.add(call);
	return () => listeners.delete(call);
}
export function update(change) {
	Object.assign(session, change);
	for (const call of listeners) call();
}

// ---- the worker
let worker = null,
	count = 0;
const waiting = new Map();

export function start() {
	if (worker) return;
	update({ boot: { phase: 'loading', step: 0, of: 5, text: 'Python' } });
	worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
	worker.onmessage = async ({ data }) => {
		if (data.boot) {
			update({ boot: data.boot });
			if (data.boot.phase === 'ready') {
				const meta = await call('meta');
				update({ meta, version: meta.version });
			}
			return;
		}
		waiting.get(data.id)(data.answer);
		waiting.delete(data.id);
	};
	worker.onerror = (event) =>
		update({ boot: { phase: 'failed', text: event.message || 'The Python worker could not start.' } });
}

// the answer of a function of api.py: its result, or { error: [name, text] }
export function call(name, ...args) {
	start();
	return new Promise((resolve) => {
		waiting.set(++count, resolve);
		worker.postMessage({ id: count, name, args });
	});
}

// ---- the molecule
export const named = () => !!session.name.trim();
export const described = () => named() && !!session.smiles.trim();

// SI values of the valid inputs
export function inputs() {
	const found = {};
	for (const [key, { v, u }] of Object.entries(session.data)) {
		const read = readValue(key, v, u);
		if (!read.err) found[key] = read.si;
	}
	return found;
}
export const isPoint = (key) => !!session.meta && session.meta.properties[key].point;
export const Tof = (key) => session.T[key] || T_REF;

// the chosen method of a row, as [value, method]; null for that of molprops, also where the chosen one has no value at the T of the row
export function picked(key) {
	const all = (session.result && session.result.methods[key]) || [],
		i = all.findIndex(([, method]) => method === session.pick[key]);
	return i > 0 ? all[i] : null;
}
// what the row shows: the chosen method, or that of molprops
export function estimateOf(key) {
	const row = session.result.rows[key];
	return picked(key) || [row['Est Data'], row['Est Method']];
}
// the rows with a chosen method: its name, and that of molprops
export const picks = () =>
	Object.keys(session.pick)
		.filter(picked)
		.map((key) => ({ key, method: picked(key)[1], first: session.result.methods[key][0][1] }));

function request() {
	const values = inputs(),
		data = {};
	for (const key of Object.keys(values)) data[key] = isPoint(key) ? [Tof(key), values[key]] : values[key];
	return JSON.stringify({
		name: session.name.trim(),
		smiles: session.smiles.trim(),
		data,
		T: session.T,
		db: session.db,
		est: session.est
	});
}

let timer = 0,
	running = false,
	again = false;

// ask molprops again, once the user pauses
export function refresh(delay = 350) {
	clearTimeout(timer);
	if (!described()) {
		again = false;
		update({ busy: false, result: null, error: null, svg: '', serial: session.serial + 1 });
		return;
	}
	update({ busy: true });
	timer = setTimeout(run, delay);
}

async function run() {
	if (running) {
		again = true;
		return;
	}
	running = true;
	if (!session.meta)
		await new Promise((resolve) => {
			const off = subscribe(() => {
				if (session.meta || session.boot.phase === 'failed') {
					off();
					resolve();
				}
			});
		});
	const id = session.id,
		smiles = session.smiles.trim(),
		asked = request();
	const answer = await call('sync', asked);
	const drawn =
		answer.error || (session.result && session.result.smiles === smiles)
			? { svg: answer.error ? '' : session.svg }
			: await call('structure', smiles, '');
	running = false;
	// the inputs changed meanwhile: this answer is already old
	if (again || !described()) {
		again = false;
		if (described()) run();
		return;
	}
	if (session.id !== id || request() !== asked) return;
	update({
		busy: false,
		result: answer.error ? null : answer,
		error: answer.error || null,
		svg: drawn.svg || '',
		serial: session.serial + 1
	});
}

// the first name makes the first molecule
export function setName(name) {
	if (session.id === null) {
		const id = ++ids;
		update({ list: [{ id }], id, name });
	} else update({ name });
	refresh();
}

// the data belong to a molecule: a new SMILES starts from an empty table, as Molecule.from_smiles does
export function setSmiles(smiles) {
	const same = smiles.trim() === session.smiles.trim();
	update(same ? { smiles } : { smiles, data: {}, T: {}, pick: {}, db: false, est: false });
	if (!same) refresh(500);
}
export function setData(data) {
	update({ data });
	refresh();
}
export function setT(T) {
	update({ T });
	refresh(0);
}
// the method of a row, for this page only: molprops keeps its own, the first of the list
export function setPick(key, method) {
	const pick = { ...session.pick };
	if (method === session.result.methods[key][0][1]) delete pick[key];
	else pick[key] = method;
	update({ pick });
}
export function load(what) {
	update({ [what]: true });
	refresh(0);
}

// ---- several molecules
let ids = 0;

// the list, with the active molecule as it is now
export function molecules() {
	const active = () => Object.fromEntries(Object.keys(blank()).map((field) => [field, session[field]]));
	return session.list.map((m) => (m.id === session.id ? { id: m.id, ...active() } : m));
}
const empty = (m) => !m.name.trim() && !m.smiles.trim() && !Object.keys(m.data).length;
// make one of the list active; an empty one is not kept when it is left. Its last answer shows at once, but Python still holds another molecule: busy until it has this one
function show(list, id, change) {
	const next = list.find((m) => m.id === id) || { id: null, ...blank() };
	update({
		list: list.filter((m) => m.id === id || !empty(m)),
		...next,
		busy: !!next.name.trim() && !!next.smiles.trim(),
		shown: session.shown + 1,
		...change
	});
	refresh(0);
}
export function switchTo(id) {
	if (id !== session.id) show(molecules(), id);
}
// a new molecule starts empty; if the active one is still empty, or there is none, the page is ready for it
export function addMolecule() {
	if (session.id === null || empty(session)) {
		update({ undo: null });
		return;
	}
	const id = ++ids;
	show([...molecules(), { id, ...blank() }], id, { undo: null });
}
// after the active one, the next takes its place, or the one before it at the end of the list
export function removeMolecule(id) {
	const list = molecules(),
		i = list.findIndex((m) => m.id === id),
		[gone] = list.splice(i, 1),
		next = list[i] || list[i - 1];
	const undo = gone.name.trim() || gone.smiles.trim() ? { gone, i } : null;
	if (id === session.id) show(list, next ? next.id : null, { undo });
	else update({ list, undo });
}
export function undoRemove() {
	const { gone, i } = session.undo,
		list = molecules();
	list.splice(i, 0, gone);
	show(list, gone.id, { undo: null });
}

// the same steps in Python, with only what was asked for
export function pythonLines() {
	const text = (value) => JSON.stringify(value.trim() || '…'),
		values = inputs(),
		keys = Object.keys(values);
	const float = (x) => (Number.isInteger(x) ? x + '.0' : String(x));
	const item = (key) => `"${key}": ` + (isPoint(key) ? `(${float(Tof(key))}, ${values[key]})` : values[key]);
	const lines = [
		'from molprops import Molecule',
		`m = Molecule(${text(session.name)})`,
		`m.from_smiles(${text(session.smiles)})`
	];
	if (keys.length === 1) lines.push(`m.add_data({${item(keys[0])}})`);
	else if (keys.length) lines.push('m.add_data({', ...keys.map((key) => `    ${item(key)},`), '})');
	// the T most rows share in one line, then the rows with another T
	const free = Object.keys(session.meta ? session.meta.properties : {}).filter(
		(key) => isPoint(key) && !(key in values)
	);
	const count = (T) => free.filter((key) => Tof(key) === T).length;
	const shared = free.map(Tof).reduce((best, T) => (count(T) > count(best) ? T : best), T_REF);
	if (shared !== T_REF) lines.push(`m.set_temperature(${float(shared)})`);
	for (const key of free) if (Tof(key) !== shared) lines.push(`m.data["${key}"]["T [K]"] = ${float(Tof(key))}`);
	if (session.db) lines.push('m.add_dbdata("all")');
	if (session.est) lines.push('m.add_estimate("all")');
	// a choice of the page does not reach Python
	for (const { key, method, first } of picks()) lines.push(`# ${key}: ${first} here, ${method} on the page`);
	return lines;
}
