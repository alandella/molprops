// Shared pieces of the interface.
import { html, Component } from '../vendor/htm-preact.js';
import { subscribe } from './session.js';

export { html, Component };

// a view that draws itself again when the shared state changes
export class View extends Component {
	componentDidMount() {
		this.off = subscribe(() => {
			if (this.changed) this.changed();
			this.setState({});
		});
		this.onEscape = (event) => {
			if (event.key === 'Escape') this.escape();
		};
		window.addEventListener('keydown', this.onEscape);
		if (this.mounted) this.mounted();
	}
	componentWillUnmount() {
		this.off();
		window.removeEventListener('keydown', this.onEscape);
	}
	escape() {
		this.setState({ msg: null });
	}
	// a copy button says so for a moment
	copy(name, text) {
		copyText(text);
		this.setState({ done: name });
		clearTimeout(this.said);
		this.said = setTimeout(() => this.setState({ done: '' }), 1500);
	}
	// a warning or an error: a box with the text, the whole message in the pop-up
	message([kind, text]) {
		return {
			kind,
			text,
			cls: /Error$/.test(kind) ? 'msg tip is-err' : 'msg tip',
			open: () => this.setState({ msg: [kind, text], copied: false })
		};
	}
	popup() {
		const { msg, copied } = this.state;
		return {
			msgOpen: !!msg,
			msgTitle: msg ? msg[0] : '',
			msgText: msg ? msg.join(': ') : '',
			copyLabel: copied ? 'Copied' : 'Copy message',
			closeMsg: () => this.setState({ msg: null }),
			copyMsg: () => {
				copyText(msg.join(': '));
				this.setState({ copied: true });
			}
		};
	}
}

// the 24 x 24 px icons used more than once
const ICONS = {
	close: ['M6 6l12 12', 'M18 6 6 18'],
	plus: ['M12 5v14', 'M5 12h14'],
	down: ['m6 9 6 6 6-6'],
	download: ['M12 4v11', 'm7 10 5 5 5-5', 'M5 20h14'],
	copy: [
		'M11 9h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z',
		'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'
	],
	json: [
		'M8 4H7a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h1',
		'M16 4h1a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-1'
	],
	warning: ['M12 3 2 21h20L12 3z', 'M12 10v5M12 18h.01']
};
export const icon = (name, size = 16, line = 2) => html`
	<svg
		aria-hidden="true" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
		stroke-width=${line} stroke-linecap="round" stroke-linejoin="round"
	>
		${ICONS[name].map((d) => html`<path d=${d}></path>`)}
	</svg>
`;

// a warning or an error in the page, from message(), and its pop-up, from popup()
export const messageBox = (w) => html`
	<button type="button" class=${w.cls} onClick=${w.open}>
		${icon('warning', 18)}
		<span role="status"><strong>${w.kind}:</strong> ${w.text}</span>
	</button>
`;
export const messagePopup = (v) => v.msgOpen && html`
	<div
		role="dialog" aria-modal="true" aria-labelledby="msg-h"
		style="position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center;
			padding: 32px; background: rgba(20, 26, 46, 0.45)"
	>
		<div style="width: 100%; max-width: 640px; background: #FFFFFF; border: 1px solid #D6DBE8; border-radius: 12px;
			padding: 20px 24px; display: flex; flex-direction: column; gap: 16px; box-sizing: border-box">
			<div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
				<h2 id="msg-h" class="h-md">${v.msgTitle}</h2>
				<button type="button" onClick=${v.closeMsg} aria-label="Close" class="btn btn-secondary btn-icon">
					${icon('close', 18)}
				</button>
			</div>
			<pre class="msg-text">${v.msgText}</pre>
			<div style="display: flex; justify-content: flex-end">
				<button type="button" onClick=${v.copyMsg} class="btn btn-secondary btn-sm">
					${icon('copy')}
					${v.copyLabel}
				</button>
			</div>
		</div>
	</div>
`;

// copy to the clipboard, also where the browser blocks navigator.clipboard
export function copyText(text) {
	const old = () => {
		const area = document.createElement('textarea');
		area.value = text;
		area.style.position = 'fixed';
		area.style.opacity = '0';
		document.body.appendChild(area);
		area.select();
		try {
			document.execCommand('copy');
		} catch {
			/* nothing left to try */
		}
		area.remove();
	};
	try {
		navigator.clipboard.writeText(text).catch(old);
	} catch {
		old();
	}
}

// a Python dictionary, from its [name, value] pairs
const py = (x) =>
	x === null || x === undefined
		? 'None'
		: x === true
			? 'True'
			: x === false
				? 'False'
				: typeof x === 'string'
					? `'${x}'`
					: Array.isArray(x)
						? `[${x.map(py).join(', ')}]`
						: typeof x === 'object'
							? dict(Object.entries(x))
							: String(x);
export const dict = (entries) => `{${entries.map(([n, x]) => `'${n}': ${py(x)}`).join(', ')}}`;

// a name without the characters Windows does not allow in a file, as molprops does
export const fileName = (name) => name.replace(/[<>:"/\\|?*]/g, '_');

export function save(name, content) {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(
		content instanceof Blob ? content : new Blob([content], { type: 'text/plain;charset=utf-8' })
	);
	link.download = name;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

// Python with its strings, comments and import words coloured; with a heading inside, the copy button goes beside it
export function Code({ lines, copy, title = 'Copy code', style, children }) {
	const parts = lines.join('\n').split(/("(?:[^"\\]|\\.)*"|#.*$|\b(?:from|import)\b)/m);
	const head = [children].flat().some(Boolean);
	const button = html`
		<button
			type="button" aria-label="Copy code" title=${title} style=${style}
			class=${head ? 'btn btn-secondary btn-sm btn-icon btn-compact' : null}
			onClick=${() => {
				copyText(
					lines
						.filter((l) => l[0] !== '#')
						.join('\n')
						.replace(/ +#.*$/gm, '')
				);
				if (copy) copy();
			}}
		>
			${icon('copy')}
		</button>
	`;
	return html`
		${head && html`<div class="quad-h" style="min-height: 0">${children}${button}</div>`}
		<div class=${head ? 'code' : 'code code-in'}>
			<pre>
				${parts.map((t, i) => (i % 2 ? html`
					<span class=${t[0] === '"' ? 's' : t[0] === '#' ? 'c' : 'k'}>${t}</span>
				` : t))}
			</pre>
			${!head && button}
		</div>
	`;
}

// a text on one line, cut at the edge: a double-click selects all of it, the arrow keys move along it
const selectAll = (e) => getSelection().selectAllChildren(e.currentTarget);
export const Line = ({ text }) => html`
	<div key=${text} class="line" tabindex="0" onDblClick=${selectAll}>${text}</div>
`;

export function Status({ children }) {
	return html`
		<div
			role="status"
			style="display: flex; gap: 10px; align-items: flex-start; background: #FFFFFF; border: 1px solid #D6DBE8;
				border-radius: 10px; padding: 12px 14px; font-size: 13px; line-height: 1.5; color: #4A5168"
		>
			${children}
		</div>
	`;
}

// what Python is doing, in words
export function bootText(boot) {
	if (boot.phase === 'loading')
		return `Loading Python${boot.step ? `, step ${boot.step} of ${boot.of}: ${boot.text}` : ''}. The first visit downloads about 60 MB.`;
	if (boot.phase === 'failed') return `Python could not start: ${boot.text}`;
	return '';
}

export const svgUrl = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
