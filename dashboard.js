'use strict';

const $ = id => document.getElementById(id);

const names = ['Regular DCA', 'DCA + Dip', 'Dip Only'];
const colors = ['#145d9f', '#137467', '#aa4d20'];

const rules = {
	Mild: [25, 5],
	Moderate: [30, 10],
	Severe: [35, 15]
};


// Formatting helpers

const money = x => '$' + d3.format(',.0f')(x);
const dollars = x => '$' + d3.format(',.2f')(x);

const signed = (x, cents = false) =>
	(x < 0 ? '−' : x > 0 ? '+' : '') + '$' +
	d3.format(cents ? ',.2f' : ',.0f')(Math.abs(x));

const compact = x =>
	(x < 0 ? '−' : '') + '$' +
	(Math.abs(x) >= 1000 ? +(Math.abs(x) / 1000).toFixed(1) + 'k' : Math.abs(x));

const date = (s, fmt = '%b %Y') => d3.utcFormat(fmt)(new Date(s));
const full = s => date(s, '%b %-d, %Y');


// Dashboard state

let years = 1, rule = 'Moderate';
let pin = null, preview = null;
let data, principal, highlightGap, highlightStrip;

const selected = () => preview ?? pin;
const cases = () => data.cases;
const indexOf = key => cases().findIndex(c => c.start.startsWith(key));


// Dashboard controls

function options(id, values, labels, update) {
	$(id).innerHTML = values.map((v, i) =>
		`<label><input type="radio" name="${id}" value="${v}">${labels[i]}</label>`
	).join('');

	$(id).onchange = e => {
		update(e.target.value);
		render();
	};
}

options('years', [1, 3, 5, 10], ['1 yr', '3 yrs', '5 yrs', '10 yrs'], v => years = +v);
options('rules', Object.keys(rules), Object.keys(rules), v => rule = v);

$('about').onclick = () => document.querySelector('dialog').showModal();
$('close').onclick = () => document.querySelector('dialog').close();

$('reset').onclick = () => {
	years = 1;
	rule = 'Moderate';
	pin = null;
	render();

	$('notice').textContent = 'Reset to one year, Moderate sensitivity.';
};

function choose(i) {
	preview = null;
	pin = i < 0 ? null : i;
	showSelection();

	$('notice').textContent = pin === null
		? 'Selection cleared'
		: date(cases()[pin].start) + ', gap ' + signed(cases()[pin].gap, true);
}

$('month').onchange = e => choose(+e.target.value);

document.querySelectorAll('[data-key]').forEach(b => {
	b.onclick = () => choose(indexOf(b.dataset.key));
});


// Common SVG helpers

function chart(id, title) {
	const box = $(id);
	const w = box.clientWidth, h = box.clientHeight;

	const svg = d3.select(box).html('').append('svg')
		.attr('width', w).attr('height', h)
		.attr('role', 'img').attr('aria-label', title);

	return { svg, w, h };
}

function label(svg, x, y, text, anchor = 'start', color, cls = '') {
	return svg.append('text')
		.attr('x', x).attr('y', y)
		.attr('text-anchor', anchor).attr('class', cls)
		.style('fill', color || null).text(text);
}

function line(svg, x, y, x2, y2, color, width = 1, dash = null) {
	return svg.append('line')
		.attr('x1', x).attr('x2', x2)
		.attr('y1', y).attr('y2', y2)
		.attr('stroke', color).attr('stroke-width', width)
		.attr('stroke-dasharray', dash);
}

function axis(svg, x, y, fn) {
	svg.append('g')
		.attr('class', 'axis')
		.attr('transform', `translate(${x},${y})`)
		.call(fn.tickPadding(7).tickSizeOuter(0));
}


// Handle hover, click and touch interactions

function bindPlot(svg, pick) {
	const locate = e => pick(...d3.pointer(e, svg.node()));

	svg.on('pointermove', e => {
		if (e.pointerType === 'touch') return;

		const i = locate(e);

		if (i !== preview) {
			preview = i;
			showSelection();
		}
	})
	.on('pointerleave', () => {
		preview = null;
		showSelection();
	})
	.on('click', e => {
		const i = locate(e);
		if (i != null) choose(pin === i ? -1 : i);
	});
}


// Chart 1: Ending balance differences by starting month

function drawGap(all) {
	const { svg, w, h } = chart('gap',
		`Dip Only minus Regular DCA by starting month. ${data.wins} of ${cases().length} ` +
		'starts ahead. Use the starting month selector for exact values.'
	);

	const left = w < 420 ? 51 : 63;
	const right = w - 15, bottom = h - 47;

	const x = d3.scaleLinear()
		.domain([0, cases().length - 1])
		.range([left, right]);

	const y = d3.scaleLinear()
		.domain([
			Math.min(0, d3.min(all, c => c.gap)),
			Math.max(0, d3.max(all, c => c.gap))
		])
		.nice(6).range([bottom, 27]);

	const zero = y(0);

	// Axes and reference line
	axis(svg, left, 0, d3.axisLeft(y)
		.ticks(6).tickSize(left - right).tickFormat(compact));

	const interval = w < 440
		? Math.ceil(cases().length / 60) * 12
		: cases().length > 100 ? 24 : 12;

	const ticks = d3.range(0, cases().length, interval);

	axis(svg, 0, bottom, d3.axisBottom(x)
		.tickValues(ticks).tickSize(0)
		.tickFormat(i => cases()[i].start.slice(0, 4)));

	label(svg, (left + right) / 2, h - 2, 'Starting month', 'middle');
	line(svg, left, zero, right, zero, '#637b90', 1.4);

	label(svg, left, 15, 'Ahead', 'start', colors[0], 'label');
	label(svg, left + 65, 15, 'Behind', 'start', colors[2], 'label');
	label(svg, right, 15, '$0 = same balance', 'end', '#43596b');

	// Plot individual starting months
	const r = Math.min(4.2, Math.max(2.4, w / 186));

	svg.append('g').selectAll('circle')
		.data(cases()).join('circle')
		.attr('cx', (_, i) => x(i))
		.attr('cy', c => y(c.gap))
		.attr('r', r)
		.attr('fill', c => c.gap > 0 ? colors[0] : colors[2])
		.attr('opacity', 0.84);

	// Highlight the selected dot and display its tooltip
	const guide = svg.append('g').attr('pointer-events', 'none');

	highlightGap = i => {
		guide.selectAll('*').remove();
		if (i == null) return;

		const c = cases()[i];
		const px = x(i), py = y(c.gap);

		line(guide, px, 24, px, bottom, '#405c76', 1.2, '3 3');

		guide.append('circle')
			.attr('cx', px).attr('cy', py)
			.attr('r', r + 3).attr('class', 'active');

		guide.append('circle')
			.attr('cx', px).attr('cy', py).attr('r', r)
			.attr('fill', c.gap > 0 ? colors[0] : colors[2]);

		const tx = Math.min(right - 73, Math.max(left + 73, px));
		const ty = py < 67 ? py + 25 : py - 24;

		guide.append('rect')
			.attr('x', tx - 73).attr('y', ty - 13)
			.attr('width', 146).attr('height', 26)
			.attr('rx', 5).attr('fill', '#17364e');

		label(guide, tx, ty + 4, date(c.start) + '  ·  ' + signed(c.gap), 'middle', 'white')
			.style('font-weight', 600);
	};

	// Find the nearest dot to the pointer
	const tree = d3.Delaunay.from(cases(), (_, i) => x(i), c => y(c.gap));

	bindPlot(svg, (px, py) => {
		const i = tree.find(px, py);
		return Math.hypot(px - x(i), py - y(cases()[i].gap)) < 20 ? i : null;
	});
}


// Chart 2: Average account growth over time

function drawLines() {
	const { svg, w, h } = chart('lines',
		'Mean balances by elapsed month. ' +
		names.map((n, i) => n + ' ' + money(data.stats[i][0])).join(', ')
	);

	const end = years * 12;
	const right = w - (w < 420 ? 100 : 119);
	const bottom = h - 42;

	const x = d3.scaleLinear().domain([0, end]).range([49, right]);

	const y = d3.scaleLinear()
		.domain([0, d3.max(data.lines.flat())])
		.nice(4).range([bottom, 16]);

	axis(svg, 49, 0, d3.axisLeft(y)
		.ticks(4).tickFormat(compact).tickSize(49 - right));

	axis(svg, 0, bottom, d3.axisBottom(x)
		.tickValues(d3.range(5).map(i => end * i / 4))
		.tickFormat(d3.format('d')).tickSize(0));

	label(svg, (49 + right) / 2, h - 2, 'Months elapsed', 'middle');

	// Include cumulative deposits as a reference
	const deposits = d3.range(end + 1).map(i => Math.min(end, i + 1) * 1000);
	const series = [...data.lines, deposits];
	const palette = [...colors, '#596e80'];

	// Calculate direct label positions to prevent overlap
	const positions = series
		.map((s, k) => ({ k, at: y(s[end]) }))
		.sort((a, b) => a.at - b.at);

	const spacing = Math.min(36, (bottom - 23) / 3);

	positions.forEach((p, i) => {
		p.ty = Math.max(p.at, i ? positions[i - 1].ty + spacing : 17);
	});

	for (let i = 3; i >= 0; i--) {
		positions[i].ty = Math.min(
			positions[i].ty,
			i === 3 ? bottom - 8 : positions[i + 1].ty - spacing
		);
	}

	// Draw the four lines
	for (const k of [3, 0, 2, 1]) {
		const curve = d3.line()
			.x((_, i) => x(i)).y(v => y(v))
			.curve(k === 3 ? d3.curveStepAfter : d3.curveLinear);

		svg.append('path')
			.attr('d', curve(series[k]))
			.attr('stroke', palette[k])
			.attr('stroke-width', k === 3 ? 1.6 : 2.5)
			.attr('stroke-dasharray', [null, '6 4', '2 3', '5 4'][k])
			.attr('fill', 'none').attr('stroke-linecap', 'round');
	}

	// Direct labels and ending balances
	for (const { k, at, ty } of positions) {
		line(svg, right, at, right + 14, ty, palette[k], 1.1);

		label(svg, right + 17, ty - 2, k === 3 ? 'Deposits' : names[k], 'start', palette[k])
			.style('font-weight', 650);

		label(svg, right + 17, ty + 13, money(series[k][end]), 'start', palette[k]);
	}

	$('growth').innerHTML =
		`Regular DCA led by <b>${money(-data.gap[0])}</b> on average versus Dip Only.`;
}


// Chart 3: Distribution of ending balances

function drawSpread(all) {
	const { svg, w, h } = chart('spread',
		'Distribution of ending balances. ' +
		names.map((n, i) => n + ' median ' + money(data.stats[i][2])).join(', ')
	);

	const bottom = h - 27, row = bottom / 3;
	const left = 22, right = w - 23;

	const extent = d3.extent([principal, ...all.flatMap(c => c.balances)]);
	const x = d3.scaleLinear(extent, [left, right]).nice(w < 420 ? 4 : 6);

	const dots = [];

	axis(svg, 0, bottom, d3.axisBottom(x)
		.ticks(w < 420 ? 4 : 6).tickSize(0).tickFormat(compact));

	// Create one distribution per strategy
	for (let k = 0; k < 3; k++) {
		const top = k * row, cy = top + row * 0.64;
		const [, lo, mid, hi] = data.stats[k];

		label(svg, 1, top + 15, names[k], 'start', colors[k], 'label');
		label(svg, w - 1, top + 15, 'Median ' + money(mid), 'end', '#2d485e');

		line(svg, x(principal), top + 20, x(principal), top + row - 1, '#5b7283', 1.5, '4 3');

		// Stack nearby dots without changing their dollar positions
		const pts = cases()
			.map((c, i) => ({ i, k, x: x(c.balances[k]) }))
			.sort((a, b) => a.x - b.x);

		const last = [];
		const radius = w < 400 ? 1.85 : 2.35;

		for (const p of pts) {
			let lane = 0;

			while (last[lane] != null && p.x - last[lane] < radius * 2 + 0.4) {
				lane++;
			}

			last[lane] = p.x;
			p.lane = lane % 2 ? (lane + 1) / 2 : -lane / 2;
		}

		const step = Math.min(
			2 * radius + 0.4,
			(row * 0.31 - 3) / Math.max(1, d3.max(pts, p => Math.abs(p.lane)))
		);

		pts.forEach(p => {
			p.y = cy + p.lane * step;
			p.radius = radius;
			dots.push(p);
		});

		// Middle 50% interval and median marker
		line(svg, x(lo), cy, x(hi), cy, colors[k], 5);

		svg.append('path')
			.attr('transform', `translate(${x(mid)},${cy})`)
			.attr('d', 'M0,-7L7,0L0,7L-7,0Z')
			.attr('fill', '#172e43').attr('stroke', 'white');
	}

	svg.insert('g', ':first-child').selectAll('circle')
		.data(dots).join('circle')
		.attr('cx', d => d.x).attr('cy', d => d.y)
		.attr('r', d => d.radius)
		.attr('fill', d => colors[d.k]).attr('opacity', 0.53);

	// Highlight the selected month across all three distributions
	const rings = svg.append('g');

	highlightStrip = i => rings.selectAll('circle')
		.data(dots.filter(p => p.i === i)).join('circle')
		.attr('cx', p => p.x).attr('cy', p => p.y)
		.attr('r', 5).attr('class', 'active');

	const tree = d3.Delaunay.from(dots, p => p.x, p => p.y);

	bindPlot(svg, (px, py) => {
		const p = dots[tree.find(px, py)];
		return Math.hypot(px - p.x, py - p.y) < 17 ? p.i : null;
	});
}


// Generate reusable HTML tables

function table(headers, rows) {
	const heading = headers.map(t => `<th scope="col">${t}</th>`).join('');

	const body = rows.map(row => {
		const cells = row.map((v, i) =>
			i ? `<td>${v}</td>` : `<th scope="row">${v}</th>`
		).join('');

		return `<tr>${cells}</tr>`;
	}).join('');

	return `
		<div class="scroll">
			<table>
				<thead><tr>${heading}</tr></thead>
				<tbody>${body}</tbody>
			</table>
		</div>
	`;
}


// Display details for a selected starting month

function showSelection() {
	const i = selected();
	const c = cases()[i];

	highlightGap(i);
	highlightStrip(i);

	$('month').value = pin ?? -1;

	document.querySelectorAll('[data-key]').forEach(b => {
		b.setAttribute('aria-pressed', String(indexOf(b.dataset.key) === pin));
	});

	if (!c) {
		$('details').innerHTML = `
			<p>Choose a dot or starting month to compare purchases, reserves and gains.
			Try the two example months to see how timing mattered.</p>

			<p><b>Why only one comparison?</b> DCA + Dip invests 80% immediately
			and saves 20% for dips. Its gap versus Regular DCA is always one fifth
			as large, in the same direction.</p>
		`;
		return;
	}

	const trade = c.trades.at(-1);
	const reason = ['', 'VIX', 'SPY decline', 'VIX and SPY decline'];

	const explanation = trade
		? `Last dip purchase on <b>${full(trade[1])}</b> after ${reason[trade[2]]} triggered the rule.`
		: 'No dip signal. Dip Only kept every contribution in reserve.';

	const history = c.trades.map(t => [
		full(t[0]), t[3].toFixed(2), t[4].toFixed(2) + '%', full(t[1]), dollars(t[5])
	]);

	const balances = names.map((n, k) => [
		n,
		dollars(c.balances[k]),
		signed(c.balances[k] - principal, true),
		dollars(c.reserves[k]),
		c.buys[k]
	]);

	const purchaseHistory = trade ? `
		<details>
			<summary>Dip Only purchase history (${history.length})</summary>
			${table(['Signal', 'VIX', 'Decline', 'Purchase', 'Amount'], history)}
		</details>
	` : '';

	$('details').innerHTML = `
		<b>${full(c.start)} – ${full(c.end)}</b> ·
		SPY ${c.spy > 0 ? '+' : ''}${c.spy.toFixed(2)}% ·
		Gap <b>${signed(c.gap, true)}</b>

		${table(['Strategy', 'Balance', 'Gain', 'Reserve', 'Buys'], balances)}

		<p>${explanation}</p>
		${purchaseHistory}
	`;
}


// Draw all three visualizations

function draw() {
	const all = Object.values(RESULTS[years]).flatMap(s => s.cases);

	drawGap(all);
	drawLines();
	drawSpread(all);
	showSelection();
}


// Update the dashboard when controls change

function render() {
	data = RESULTS[years][rule];
	principal = years * 12000;
	preview = null;

	// Clear the selection if the new horizon has insufficient history
	if (pin != null && pin >= cases().length) {
		pin = null;
		$('notice').textContent = 'That start has too little history for this horizon. Selection cleared.';
	}

	for (const [id, val] of [['years', years], ['rules', rule]]) {
		document.querySelector(`input[name="${id}"][value="${val}"]`).checked = true;
	}

	const n = cases().length;
	const [v, d] = rules[rule];

	$('signal').innerHTML =
		`<b>VIX ≥ ${v} or SPY down ≥ ${d}%</b>From its 252-session closing high`;

	$('metrics').innerHTML = `
		<div><strong>${data.wins} <small>of ${n}</small></strong>Waiting won</div>
		<div><strong>${signed(data.gap[0])}</strong>Average gap</div>
		<div><strong>${data.idle} <small>of ${n}</small></strong>No dip purchase</div>
	`;

	$('range').innerHTML =
		`Middle 50% of gaps <b>${signed(data.gap[1])} to ${signed(data.gap[3])}</b> · ` +
		`${date(cases()[0].start)} – ${date(cases().at(-1).start)} starts`;

	$('spread-caption').textContent =
		`${n} starts per strategy · ${money(principal)} contributed per account`;

	$('month').innerHTML = '<option value="-1">All starts</option>' +
		cases().map((c, i) => `<option value="${i}">${date(c.start)}</option>`).join('');

	draw();
}

render();


// Redraw charts when the window dimensions change

let lastWidth = 0;

const observer = new ResizeObserver(() => {
	const size = ['gap', 'lines', 'spread']
		.map(id => [$(id).clientWidth, $(id).clientHeight])
		.join();

	if (size !== lastWidth) {
		lastWidth = size;
		draw();
	}
});

for (const id of ['gap', 'lines', 'spread']) {
	observer.observe($(id));
}