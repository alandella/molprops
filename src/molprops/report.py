__all__ = [
	"export_table",
	"next_filename",
	"print_fit_results",
	"print_log",
	"print_table",
]

import csv
import io
import json
import math
import re
from datetime import datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any

from .constants import MISSING, PROGRAM
from .errors import InputError
from .properties import PROPERTIES

# type hints only: fitting.py imports this module
if TYPE_CHECKING:
	from .fitting import FitResults


def print_table(
	title: str, data: dict[str, dict[str, Any]], filename: str | None
) -> None:
	"""
	Print the data table to stdout, and to a file if given.
	"""
	# one row per property
	rows: list[tuple[str, ...]] = [
		(
			"Property",
			"T [K]",
			"Data",
			"DB Data",
			"Est Data",
			"Unit",
			"DB Source",
			"Est Method",
		)
	]

	for key, row in data.items():
		# style: T with 2 decimals, omega with 6, others scientific
		if key.startswith("T_"):
			style = ".2f"
		elif key == "omega":
			style = ".6f"
		else:
			style = ".4e"

		# extract
		T = row["T [K]"]
		values = (row["Data"], row["DB Data"], row["Est Data"])

		# append to table
		rows.append(
			(
				key,
				MISSING if T is None else f"{T:.2f}",
				*(MISSING if value is None else f"{value:{style}}" for value in values),
				row["Unit"],
				row["DB Source"] or MISSING,
				row["Est Method"] or MISSING,
			)
		)

	# column widths
	w = [max(len(cell) for cell in column) for column in zip(*rows)]

	# same width for the three values; sources fit their text
	width = max(w[i] for i in (2, 3, 4))
	for i in (2, 3, 4):
		w[i] = width

	# lines: numbers aligned to the right, text to the left
	right = (1, 2, 3, 4)
	lines = [
		"  ".join(
			f"{cell:>{w[i]}}" if i in right else f"{cell:<{w[i]}}"
			for i, cell in enumerate(cells)
		).rstrip()
		for cells in rows
	]

	# rule and table
	rule = "-" * (sum(w) + 2 * (len(w) - 1))
	table = "\n".join([title, rule, lines[0], rule, *lines[1:], rule])

	print_log(table, filename)


def print_fit_results(title: str, results: "FitResults", filename: str | None) -> None:
	"""
	Print the results of a fit to stdout, and to a file if given.
	"""
	d = results
	unit = PROPERTIES[d.key].unit

	def number(value: float | None, style: str = ".4e") -> str:
		return MISSING if value is None or not math.isfinite(value) else f"{value:{style}}"

	def percent(value: float | None) -> str:
		return MISSING if value is None else f"{100 * value:.3f}%"

	# one row per column: value, error and both bounds, then fixed
	rows: list[tuple[str, str, str, str, str]] = []
	for name, value in d.parameters.items():
		interval = d.intervals[name]
		if name in d.unused:
			rows.append((name, number(value), "", "unused", ""))
		elif interval is None:
			rows.append((name, number(value), number(d.errors[name]), MISSING, ""))
		else:
			rows.append((name, number(value), number(d.errors[name]), number(interval[0]), number(interval[1])))
	for name, value in d.fixed.items():
		rows.append((f"{name} (fixed)", number(value), "", "", ""))

	# numbers aligned right, so their decimal points line up
	w = [max(len(row[i]) for row in rows) for i in range(5)]
	w[0] = max(w[0], len("Parameter"))
	w[1] = max(w[1], len("Value"))
	w[2] = max(w[2], len("Std error"))

	def span(low: str, high: str) -> str:
		if not high:
			return low
		return f"[{low:>{w[3]}}, {high:>{w[4]}}]"

	header = f"{'Parameter':<{w[0]}}  {'Value':>{w[1]}}  {'Std error':>{w[2]}}  95% interval"
	table = [f"{a:<{w[0]}}  {b:>{w[1]}}  {c:>{w[2]}}  {span(e, f)}".rstrip() for a, b, c, e, f in rows]
	statistics = [
		f"{'Stat':<9}{'Value':<17}  {'Stat':<10}Value",
		f"R2       {number(d.R2, '.6f'):<17}  adj. R2   {number(d.adj_R2, '.6f')}",
		f"RMSE     {number(d.RMSE) + ' ' + unit:<17}  MAE       {number(d.MAE)} {unit}",
		f"AAD      {percent(d.AAD):<17}  max|dev|  {percent(d.max_dev)}",
		f"AIC      {number(d.AIC, '.2f'):<17}  BIC       {number(d.BIC, '.2f')}",
	]
	rule = "-" * max(len(line) for line in [header, *table, *statistics])

	# the fit itself: colons aligned, the short values aligned right
	facts = {
		"converged": "yes" if d.converged else "no",
		"points": str(d.n_points),
		"params": str(d.n_parameters),
		"dof": str(d.dof),
	}
	width = max(len(value) for value in facts.values())

	lines = [
		title,
		f"{d.key} fit, {d.source} ({d.equation})",
		"",
		f"{'T_range':<9} : [{d.T_min:.2f}, {d.T_max:.2f}] K",
		*(f"{name:<9} : {value:>{width}}" for name, value in facts.items()),
		f"{'methods':<9} : {', '.join(d.methods)}",
		rule,
		header,
		rule,
		*table,
		rule,
		statistics[0],
		rule,
		*statistics[1:],
		rule,
	]
	if d.uncertainty is not None:
		lines.append(f"uncertainties: {d.uncertainty}")
	if d.notes:
		lines.append(f"notes: {'; '.join(d.notes)}")

	print_log("\n".join(lines), filename)


def print_log(text: str, filename: str | None) -> None:
	"""
	Print a text with program name and time, and save it if asked.
	"""
	# program name above, date and time below; same text in the file
	now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
	log = f"{PROGRAM}\n\n{text}\n\nlog generated at {now}"
	print(log)

	# check file
	if filename is not None:
		path = next_filename(filename)
		path.write_text(log + "\n", encoding="utf-8", newline="\n")
		print(f"Saved to {path}")


def export_table(
	header: dict[str, Any], data: dict[str, dict[str, Any]], filetype: str, filename: str
) -> Path:
	"""
	Write the data table as CSV or JSON, named with date and time.
	"""
	kind = filetype.upper() if isinstance(filetype, str) else None
	if kind not in ("CSV", "JSON"):
		raise InputError(f"filetype must be 'CSV' or 'JSON', got {filetype!r}")

	text = format_csv(data) if kind == "CSV" else format_json(header, data)

	# <filename>_<ISO 8601 basic>: no colons, not allowed on Windows
	now = datetime.now().strftime("%Y%m%d_T%H%M%S")
	stem = f"{filename}_{now}"
	path = Path(f"{stem}.{kind.lower()}")
	path.parent.mkdir(parents=True, exist_ok=True)

	# never overwrite: "x" fails if the file exists; then _01, _02, ...
	number = 0
	while True:
		try:
			with path.open("x", encoding="utf-8", newline="\n") as file:
				file.write(text)
			return path
		except FileExistsError:
			number += 1
			path = Path(f"{stem}_{number:02d}.{kind.lower()}")


def format_csv(data: dict[str, dict[str, Any]]) -> str:
	"""
	Data table as CSV text: one row per property, empty if missing.
	"""
	buffer = io.StringIO()
	writer = csv.writer(buffer, lineterminator="\n")

	# the columns of the rows, as in the printed table
	writer.writerow(("Property", *next(iter(data.values()))))
	for key, row in data.items():
		cells = (clean(value) for value in row.values())
		writer.writerow((key, *("" if cell is None else cell for cell in cells)))

	return buffer.getvalue()


def format_json(header: dict[str, Any], data: dict[str, dict[str, Any]]) -> str:
	"""
	Molecule and data table as JSON text, null if missing.
	"""
	table = {key: {column: clean(value) for column, value in row.items()} for key, row in data.items()}
	content = {"program": PROGRAM, "molecule": header, "data": table}

	return json.dumps(content, indent="\t", ensure_ascii=False, allow_nan=False) + "\n"


def clean(value: Any) -> float | str | None:
	"""
	Plain float or text of a cell; None if missing or not finite.
	"""
	if value is None or isinstance(value, str):
		return value

	# numpy scalars too; NaN and inf are no usable value
	number = float(value)
	return number if math.isfinite(number) else None


def next_filename(filename: str | Path) -> Path:
	"""
	Create the next free file <fname>_nn.<fext> and return its path.
	"""
	path = Path(filename)
	path.parent.mkdir(parents=True, exist_ok=True)
	name = re.sub(r"_\d{2}$", "", path.stem)
	pattern = re.compile(
		rf"{re.escape(name)}_(\d{{2,}}){re.escape(path.suffix)}", re.IGNORECASE
	)

	# numbers already in use
	matches = [pattern.fullmatch(file.name) for file in path.parent.iterdir()]

	# number
	nn = max((int(match[1]) for match in matches if match), default=-1) + 1

	# never overwrite: if the file exists, try the next number
	while True:
		out = path.with_name(f"{name}_{nn:02d}{path.suffix}")
		try:
			out.touch(exist_ok=False)
			return out
		except FileExistsError:
			nn += 1
