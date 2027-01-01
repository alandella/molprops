// Python in a worker, so the page stays responsive. There is no server: molprops runs in this tab.
import { boot } from './python.js';

let RDKit, api;

// an SVG of the structure, by the same RDKit; molprops' draw_structure needs the desktop one
function structure(smiles, legend) {
	const molecule = RDKit.get_mol(smiles);
	try {
		const draw = (options) =>
			molecule.get_svg_with_highlights(
				JSON.stringify({
					width: 568,
					height: 308,
					minFontSize: 20,
					bondLineWidth: 4,
					clearBackground: false,
					legend,
					...options
				})
			);
		// thinner bonds where a big molecule is drawn small: the width RDKit scales to the drawing, kept between 2 and 4 px
		const scaled = Math.min(
			...[...draw({ scaleBondWidth: true }).matchAll(/stroke-width:([\d.]+)/g)].map((m) => +m[1])
		);
		return { svg: draw({ bondLineWidth: Math.max(2, Math.min(4, scaled)) }) };
	} finally {
		molecule.delete();
	}
}

const ready = boot((step, of, text) => postMessage({ boot: { phase: 'loading', step, of, text } })).then(
	(started) => {
		({ RDKit, api } = started);
		postMessage({ boot: { phase: 'ready' } });
	},
	(error) => {
		const reason = String(error.message || error)
			.trim()
			.split('\n')
			.pop();
		// what the browser says when a download does not get through
		const offline = /failed to fetch|networkerror|load failed|dynamically imported|can't fetch metadata/i.test(
			reason
		);
		postMessage({
			boot: {
				phase: 'failed',
				text: offline ? 'a download failed. Check the connection, then reload the page.' : reason
			}
		});
		throw error;
	}
);
ready.catch(() => {});

onmessage = async ({ data: { id, name, args } }) => {
	try {
		await ready;
		postMessage({ id, answer: name === 'structure' ? structure(...args) : JSON.parse(api[name](...args)) });
	} catch (error) {
		postMessage({
			id,
			answer: {
				error: [
					'Error',
					String(error.message || error)
						.trim()
						.split('\n')
						.pop()
				]
			}
		});
	}
};
