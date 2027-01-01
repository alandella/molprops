"""
Deterministic group assignment for ugropy, in plain Python.

ugropy looks for the fewest groups that cover every atom once. Several
assignments can tie; its default solver returns any of them, and the choice can
change with the way the SMILES is written. Here ties are broken by the groups:
1. fewest fallback groups ("... except as above");
2. then the more specific groups, later in ugropy's table.
"""


def _parts(fragments):
	"""
	Independent sub-problems: fragments that share no atom do not interact.
	"""
	left = set(range(len(fragments)))
	while left:
		part, stack = set(), [min(left)]
		while stack:
			i = stack.pop()
			if i in part:
				continue
			part.add(i)
			stack += [j for j in left if j not in part and fragments[i] & fragments[j]]
		left -= part
		yield sorted(part)


def _best_cover(fragments, names, rank, part):
	atoms = frozenset().union(*(fragments[i] for i in part))
	covering = {a: [i for i in part if a in fragments[i]] for a in atoms}
	largest = max(len(fragments[i]) for i in part)
	size, best, best_key = None, None, None

	def key(chosen):
		fallback = sum("except as above" in names[i] for i in chosen)
		return fallback, sorted(-rank[names[i]] for i in chosen), sorted(sorted(fragments[i]) for i in chosen)

	def search(left, chosen):
		nonlocal size, best, best_key
		if not left:
			new = key(chosen)
			if size is None or best_key is None or len(chosen) < size or new < best_key:
				size, best, best_key = len(chosen), chosen, new
			return
		if size is not None and len(chosen) + -(-len(left) // largest) > size:
			return
		options = min(([i for i in covering[a] if fragments[i] <= left] for a in sorted(left)), key=len)
		for i in sorted(options, key=lambda i: -len(fragments[i])):
			search(left - fragments[i], chosen + [i])

	search(atoms, [])
	return best


def solve_one_problem(self, not_valid_solutions=()):
	"""
	Drop-in for ugropy's DefaultSolver.solve_one_problem (one solution only).
	"""
	if not_valid_solutions:
		raise NotImplementedError("One solution only")

	keys = list(self.overlapped_fragments)
	fragments = [frozenset(int(a) for a in atoms) for atoms in self.overlapped_fragments.values()]
	names = [key.rsplit("_", 1)[0] for key in keys]

	# self.fragments follows ugropy's table of groups
	rank = {}
	for key in self.fragments:
		rank.setdefault(key.rsplit("_", 1)[0], len(rank))

	chosen = []
	for part in _parts(fragments):
		best = _best_cover(fragments, names, rank, part)
		if best is None:
			return None
		chosen += best

	self.selected_fragments.append([keys[i] for i in sorted(chosen)])
	return [int(i in chosen) for i in range(len(keys))]
