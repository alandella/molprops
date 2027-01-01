// Starts Python, RDKit.js and molprops in the browser. Used by worker.js and by tests/test_bridge.py.
import { BRIDGE, MODULES, PACKAGES, PYODIDE, RDKIT, SOURCE } from './config.js';

const STEPS = ['RDKit', 'Python', 'numpy, scipy and pandas', 'chemicals, thermo and ugropy', 'molprops'];

async function text(url, options) {
	const answer = await fetch(url, options);
	if (!answer.ok) throw new Error(`${url} not found (${answer.status})`);
	return answer.text();
}

// report(step, of, text) is called at the start of each step
export async function boot(report = () => {}) {
	// the files of the repository change together: never an old copy of one
	const own = { cache: 'no-cache' };
	const step = (i) => report(i + 1, STEPS.length, STEPS[i]);
	step(0);
	// the repository files first: a wrong folder shows at once, not after the downloads
	const sources = await Promise.all(
		MODULES.map(async (name) => [name, await text(`${SOURCE}${name}.py`, own)])
	).catch((error) => {
		throw new Error(`${error.message}. Serve the root folder of the repository and open its index.html.`);
	});
	const bridge = await Promise.all(
		['bridge', 'setcover', 'api'].map(async (name) => [name, await text(`${BRIDGE}${name}.py`, own)])
	);

	// RDKit.js is a classic script that defines initRDKitModule; Pyodide needs a module worker
	const script = await text(RDKIT + 'RDKit_minimal.js');
	const RDKit = await new Function(script + '\nreturn initRDKitModule;')()({
		locateFile: () => RDKIT + 'RDKit_minimal.wasm'
	});

	step(1);
	const { loadPyodide } = await import(PYODIDE + 'pyodide.mjs');
	const python = await loadPyodide({ indexURL: PYODIDE });

	step(2);
	await python.loadPackage(['numpy', 'scipy', 'pandas', 'platformdirs', 'typing-extensions', 'micropip'], {
		messageCallback() {}
	});

	step(3);
	const micropip = python.pyimport('micropip');
	await micropip.install.callKwargs(PACKAGES, { deps: false });

	step(4);
	const site = python.runPython('import site; site.getsitepackages()[0]');
	python.FS.mkdirTree(`${site}/molprops`);
	for (const [name, source] of sources) python.FS.writeFile(`${site}/molprops/${name}.py`, source);
	for (const [name, source] of bridge) python.FS.writeFile(`${site}/${name}.py`, source);
	python.globals.set('RDKitJS', RDKit);
	python.runPython('import bridge\nbridge.install(RDKitJS)');
	return { RDKit, python, api: python.pyimport('api') };
}
