// Where the page loads Python from. Versions are pinned: these are the ones molprops was tested with.
const cdn = 'https://cdn.jsdelivr.net/';

export const PYODIDE = cdn + 'pyodide/v314.0.8/full/';
export const RDKIT = cdn + 'npm/@rdkit/rdkit@2026.9.3/dist/';

// pure-Python packages, from PyPI; ugropy's own rdkit and pulp have no browser build (see py/bridge.py)
export const PACKAGES = [
	'chemicals==1.5.2',
	'thermo==0.6.1',
	'fluids==1.3.1',
	'ugropy==3.2.6',
	'pint==0.26.2',
	'pubchempy==1.0.5',
	'flexcache==0.3',
	'flexparser==0.4'
];

// molprops itself and its docs, straight from the repository: serve its root folder
export const SOURCE = new URL('../../src/molprops/', import.meta.url).href;
export const MODULES = [
	'__init__',
	'constants',
	'databank',
	'equations',
	'errors',
	'estimate',
	'fitters',
	'fitting',
	'groups',
	'molecule',
	'properties',
	'report',
	'utils'
];
export const BRIDGE = new URL('../py/', import.meta.url).href;
export const LOGO = new URL('../assets/logo.svg', import.meta.url).href;
export const DOCS = new URL('../../docs/', import.meta.url).href;

export const REPO = 'alandella/molprops';
