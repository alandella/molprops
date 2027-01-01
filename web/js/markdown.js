// The markdown of docs/*.md as HTML: headings are split off by the Docs view, the rest is here.
import katex from '../vendor/katex/katex.mjs';

export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const math = (tex, displayMode) =>
	katex.renderToString(tex.trim(), { displayMode, output: 'html', throwOnError: false, strict: 'ignore' });
// m3 and cm3 as m³ and cm³ in running text, not in code
const sup = (s) => s.replace(/\b(c?m|sp)3\b/g, (_, u) => (u === 'sp' ? 'sp<sup>3</sup>' : u + '³'));

const VIEWS = { 'databank.md': 'd0', 'estimate.md': 'e-properties', 'fitting.md': 'f0' };
// inline markdown: math, code, links, bold, italic
export function inline(s) {
	// math and code first, so their contents are not touched
	const parts = [],
		keep = (part) => `\uE000${parts.push(part) - 1}\uE000`;
	// a short symbol stays on the line of the punctuation after it
	s = s.replace(/\$([^$]{1,20})\$([.,;:])/g, (_, t, p) =>
		keep(`<span style="white-space: nowrap">${math(t, false)}${p}</span>`)
	);
	s = s
		.replace(/\$([^$]+)\$/g, (_, t) => keep(math(t, false)))
		.replace(/`([^`]+)`/g, (_, t) => keep(`<span class="mono">${esc(t)}</span>`))
		.replace(/<br>/g, '\uE001');
	s = sup(esc(s));
	// links to the web, and to the other files of the docs at their first article
	s = s.replace(/\[([^\]]+)\]\(([^()\s]+(?:\([^)]*\)[^()\s]*)?)\)/g, (_, t, u) =>
		/^https?:\/\//.test(u) ? `<a href="${u}">${t}</a>` : VIEWS[u] ? `<a href="#/docs/${VIEWS[u]}">${t}</a>` : t
	);
	s = s.replace(/(^|\s)(https:\/\/[^\s<]+)/g, '$1<a href="$2">$2</a>');
	s = s
		.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
		.replace(/\*([^*]+)\*/g, '<em>$1</em>')
		.replace(/\uE001/g, '<br>');
	return s.replace(/\uE000(\d+)\uE000/g, (_, n) => parts[+n]);
}

const cells = (line) =>
	line
		.split('|')
		.slice(1, -1)
		.map((c) => c.trim());

function table(rows) {
	const widths = rows[0].join('|') === 'Label|Function|Source' ? [30, 44, 26] : null;
	const head = rows[0]
		.map((h, n) => `<th scope="col"${widths ? ` style="width: ${widths[n]}%"` : ''}>${inline(h)}</th>`)
		.join('');
	const body = rows
		.slice(2)
		.map(
			(r) =>
				`<tr>${r.map((c) => `<td>${['—', '-', ''].includes(c) ? '<span class="na">—</span>' : inline(c)}</td>`).join('')}</tr>`
		)
		.join('');
	return `<table class="t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function python(body, foot) {
	const code = body
		.map((b, i) => {
			const nl = i < body.length - 1 ? '\n' : '',
				k = b.indexOf('#');
			return k < 0 ? esc(b) + nl : `${esc(b.slice(0, k))}<span class="c">${esc(b.slice(k))}${nl}</span>`;
		})
		.join('');
	return `<div class="pybox"><div class="pybox-h">Python code</div><pre>${code}</pre>${foot}</div>`;
}

const ITEM = /^(-|\d+\.) /;

export function block(text) {
	const out = [],
		lines = text.split('\n');
	let i = 0,
		para = [];
	const flush = () => {
		if (para.length) {
			out.push(`<p>${inline(para.join(' '))}</p>`);
			para = [];
		}
	};
	const until = (end) => {
		const body = [];
		i++;
		while (i < lines.length && !end(lines[i])) body.push(lines[i++]);
		i++;
		return body;
	};
	while (i < lines.length) {
		const l = lines[i];
		if (l.trim() === '$$') {
			flush();
			out.push(math(until((x) => x.trim() === '$$').join('\n'), true));
			continue;
		}
		const item = ITEM.exec(l);
		if (item) {
			flush();
			const items = [],
				tag = item[1] === '-' ? 'ul' : 'ol';
			while (i < lines.length && ITEM.test(lines[i])) {
				let t = lines[i++].replace(ITEM, '');
				while (i < lines.length && /^ {2,}\S/.test(lines[i])) t += ' ' + lines[i++].trim();
				items.push(`<li>${inline(t)}</li>`);
			}
			out.push(`<${tag}>${items.join('')}</${tag}>`);
			continue;
		}
		if (l.startsWith('```')) {
			flush();
			const lang = l.slice(3).trim(),
				body = until((x) => x.startsWith('```'));
			if (lang === 'math') {
				out.push(math(body.join('\n'), true));
				continue;
			}
			if (lang !== 'python') {
				out.push(`<div class="pybox"><pre>${esc(body.join('\n'))}</pre></div>`);
				continue;
			}
			// the Inputs line of a method, if it follows, closes the box
			let j = i,
				foot = '';
			while (j < lines.length && lines[j].trim() === '') j++;
			if (j < lines.length && lines[j].startsWith('**Inputs:**')) {
				const last = [];
				while (j < lines.length && lines[j].trim() !== '') last.push(lines[j++]);
				foot = `<div class="pybox-in">${inline(last.join(' '))}</div>`;
				i = j;
			}
			out.push(python(body, foot));
			continue;
		}
		if (l.startsWith('|')) {
			flush();
			const rows = [];
			while (i < lines.length && lines[i].startsWith('|')) rows.push(cells(lines[i++]));
			out.push(table(rows));
			continue;
		}
		if (l.trim() === '' || l.trim() === '---') {
			flush();
			i++;
			continue;
		}
		para.push(l);
		i++;
	}
	flush();
	return out.join('\n');
}

// a heading and what is under it, for each heading of a level
export function split(text, level) {
	const [intro, ...rest] = text.split(new RegExp(`^${'#'.repeat(level)} `, 'm'));
	return {
		intro,
		parts: rest.map((part) => {
			const n = part.indexOf('\n');
			return n < 0 ? { head: part, body: '' } : { head: part.slice(0, n), body: part.slice(n + 1) };
		})
	};
}

// a body with its #### headings as titled sections
export function sections(body) {
	const { intro, parts } = split(body, 4);
	return (
		block(intro)
		+ parts
			.map((p) => `<section class="doc-labels"><h2 class="h-md">${inline(p.head)}</h2>${block(p.body)}</section>`)
			.join('')
	);
}
