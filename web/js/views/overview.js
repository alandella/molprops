// Overview: what the tool does, with the first rows of some molecules.
import { html, View, Code } from '../ui.js';
import { addMolecule, molecules, refresh, session, setName, setSmiles, switchTo, update } from '../session.js';
import { PROPERTIES, T_REF } from '../properties.js';
import { REPO } from '../config.js';
import { TurningBox } from './turning-box.js';

// the number of properties, from the same list as the table
const COUNT = Object.keys(PROPERTIES).length;
const PIP = ['pip install molprops  # not on PyPI yet'];
// the quick start of the package: an example to copy, not a result
const START = [
	'from molprops import Molecule',
	'm = Molecule("Ethanol")',
	'm.from_smiles("CCO")',
	'm.add_data({"T_nb": 351.44})',
	'm.add_dbdata("all")',
	'm.add_estimate("all")',
	'm.fit.get_coefficients("P_sat", "PERRY")'
];
let stars = null;

// down to a heading, without changing the address: the hash is that of the page
const to = (id) => (e) => {
	e.preventDefault();
	document
		.getElementById(id)
		.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};

// a molecule of the box, on the Molecule page: the one already there, or a new one beside those of the user
function openExample({ name, smiles, T }) {
	const there = molecules().find((m) => m.smiles.trim() === smiles);
	if (there) {
		switchTo(there.id);
		return;
	}
	addMolecule();
	setName(name);
	setSmiles(smiles);
	update({
		T: T === T_REF ? {} : Object.fromEntries(['P_sat', 'v_ls', 'Cp_l'].map((key) => [key, T])),
		db: true,
		est: true
	});
	refresh(0);
}

export class Overview extends View {
	mounted() {
		// the count only shows once the repository is public
		if (stars === null)
			fetch(`https://api.github.com/repos/${REPO}`)
				.then((r) => (r.ok ? r.json() : null))
				.then((r) => {
					if (r) {
						stars = r.stargazers_count;
						this.setState({});
					}
				})
				.catch(() => {});
	}
	render() {
		return page({ version: session.version ? `v${session.version} · web` : 'web', stars });
	}
}

const page = (v) => html`
	<main style="flex: 1 0 auto; display: flex; flex-direction: column">
		<section aria-labelledby="hero-h" class="ov-in ov-hero">
			<div style="flex: 1 1 440px; max-width: 612px; min-width: 0; display: flex; flex-direction: column; gap: 18px">
				<span
					class="mono"
					style="align-self: flex-start; font-size: 12px; font-weight: 600; padding: 2px 8px;
						border: 1px solid #D6DBE8; border-radius: 999px; background: #FFFFFF"
				>
					${v.version}
				</span>
				<h1 id="hero-h" style="margin: 0; font-size: 40px; line-height: 1.15; font-weight: 600">
					Quickly estimate physical<br />properties from SMILES
				</h1>
				<p style="margin: 0; font-size: 18px; line-height: 1.5; color: #4A5168">
					Databank values, group-contribution estimates and fitted correlations for ${COUNT} physico-chemical properties, neatly listed side by side in one table.
				</p>
				<div style="display: flex; flex-wrap: wrap; gap: 12px">
					<a class="btn btn-primary" href="#/molecule">Input your Molecule</a>
					<a class="btn btn-secondary" href="#/overview" onClick=${to('start-h')}>
						Install with pip
						<svg
							aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
							stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
						>
							<path d="M5 12h14M13 6l6 6-6 6"></path>
						</svg>
					</a>
					<a class="btn btn-secondary" href="#/docs">Read the docs</a>
				</div>
				<div style="display: flex; flex-wrap: wrap; gap: 12px">
					<a class="btn btn-github" href=${`https://github.com/${REPO}`}>
						<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
							<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"></path>
						</svg>
						Star on GitHub
						${v.stars !== null && html`
							<span
								class="mono" title="Stars on GitHub"
								style="margin-left: 4px; padding-left: 10px; border-left: 1px solid #3D444D;
									display: inline-flex; align-items: center; gap: 6px; font-size: 13px;
									font-weight: 600; color: #9198A1"
							>
								${v.stars}
								<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="#9198A1">
									<path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"></path>
								</svg>
							</span>
						`}
					</a>
				</div>
			</div>
			<div style="flex: 1 1 560px; min-width: 0"><${TurningBox} open=${openExample} /></div>
		</section>
		<div class="ov-more">
			<a href="#/overview" onClick=${to('steps-h')}>
				See how it works
				<svg aria-hidden="true" width="40" height="40" viewBox="0 0 40 40">
					<circle cx="20" cy="20" r="20" fill="#FFFFFF"></circle>
					<path
						class="arrow" d="M20 11v17M12.5 20.5 20 28l7.5-7.5" fill="none" stroke="#0027A4"
						stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"
					></path>
				</svg>
			</a>
		</div>
		<div class="ov-sheet">
			<div class="ov-in">
				<section aria-labelledby="steps-h" style="display: flex; flex-direction: column; gap: 18px">
					<h2 id="steps-h" class="h-lg">From SMILES to physical properties</h2>
					<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px">
						<article class="card" style="display: flex; flex-direction: column; gap: 10px">
							<span class="step">01<span> - molecule</span></span>
							<h3 class="h-md">Draw</h3>
							<p style="margin: 0; font-size: 14px; line-height: 1.5; color: #4A5168; flex: 1 0 auto">
								A SMILES string gives the structure drawn by RDKit, with its formula, molar mass, InChI, types and groups.
							</p>
							<a href="#/molecule" style="font-size: 14px; font-weight: 600">Go to Molecule page →</a>
						</article>
						<article class="card" style="display: flex; flex-direction: column; gap: 10px">
							<span class="step">02<span> - database</span></span>
							<h3 class="h-md">Look up</h3>
							<p style="margin: 0; font-size: 14px; line-height: 1.5; color: #4A5168; flex: 1 0 auto">
								Measured values from the <span class="mono">chemicals</span> and <span class="mono">thermo</span> databanks, each shown with its source, such as PERRY or HEOS.
							</p>
							<a href="#/molecule" style="font-size: 14px; font-weight: 600">Go to Molecule page →</a>
						</article>
						<article class="card" style="display: flex; flex-direction: column; gap: 10px">
							<span class="step">03<span> - properties</span></span>
							<h3 class="h-md">Estimate</h3>
							<p style="margin: 0; font-size: 14px; line-height: 1.5; color: #4A5168; flex: 1 0 auto">
								Group-contribution and corresponding-states estimates for ${COUNT} properties, each method linked to its original source.
							</p>
							<a href="#/docs" style="font-size: 14px; font-weight: 600">Go to Docs page →</a>
						</article>
						<article class="card" style="display: flex; flex-direction: column; gap: 10px">
							<span class="step">04<span style="font-weight: 400"> - correlations</span></span>
							<h3 class="h-md">Fit</h3>
							<p style="margin: 0; font-size: 14px; line-height: 1.5; color: #4A5168; flex: 1 0 auto">
								Databank correlations fitted to the estimate, so a compound without data gets coefficients in the same form.
							</p>
							<a href="#/fitting" style="font-size: 14px; font-weight: 600">Go to Fitting page →</a>
						</article>
					</div>
				</section>
				<section aria-labelledby="start-h" style="display: flex; flex-direction: column; gap: 18px">
					<h2 id="start-h" class="h-lg">Get started</h2>
					<div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: stretch">
						<article
							class="card"
							style="flex: 1 1 360px; min-width: 0; display: flex; flex-direction: column; gap: 12px"
						>
							<h3 class="h-md">In your own browser</h3>
							<p style="margin: 0; font-size: 15px; font-weight: 600">Nothing to install.</p>
							<p style="margin: 0; font-size: 14px; line-height: 1.5; color: #4A5168">
								Pyodide runs Python in this tab and loads RDKit, <span class="mono">chemicals</span>, <span class="mono">thermo</span> and <span class="mono">ugropy</span>, so your data stays in this tab. The first visit takes a moment while the packages download; after that the page runs the same <span class="mono">molprops</span> as the Python package.
							</p>
							<ol style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column;
								gap: 10px">
								<li style="display: flex; gap: 12px; align-items: baseline">
									<span class="mono num" aria-hidden="true">1</span>
									<span style="font-size: 14px; line-height: 1.5">
										<strong style="font-weight: 600">Describe the molecule.</strong> <span style="color: #4A5168">
											Enter its name and SMILES, then add any value you have measured, such as the normal boiling point <span class="mono">T_nb</span>, which wins over the databank.
										</span>
									</span>
								</li>
								<li style="display: flex; gap: 12px; align-items: baseline">
									<span class="mono num" aria-hidden="true">2</span>
									<span style="font-size: 14px; line-height: 1.5">
										<strong style="font-weight: 600">Fill the table.</strong> <span style="color: #4A5168">
											Press Load database data for the databank values, then Estimate properties for the missing ones, each evaluated with its own reported method.
										</span>
									</span>
								</li>
								<li style="display: flex; gap: 12px; align-items: baseline">
									<span class="mono num" aria-hidden="true">3</span>
									<span style="font-size: 14px; line-height: 1.5">
										<strong style="font-weight: 600">Take it further.</strong> <span style="color: #4A5168">
											Export the table as CSV or JSON for a spreadsheet or a process simulator, or fit a databank correlation to the estimates on the Fitting page.
										</span>
									</span>
								</li>
							</ol>
						</article>
						<article
							class="card"
							style="flex: 1 1 360px; min-width: 0; display: flex; flex-direction: column; gap: 12px"
						>
							<h3 class="h-md">In Python</h3>
							<${Code} lines=${PIP} style="top: 50%; transform: translateY(-50%)" />
							<${Code} lines=${START} />
							<a href=${`https://github.com/${REPO}`} style="font-size: 14px; font-weight: 600">
								See the source on GitHub
							</a>
						</article>
					</div>
				</section>
			</div>
		</div>
	</main>
`;
