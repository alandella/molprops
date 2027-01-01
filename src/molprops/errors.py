__all__ = [
	"DataWarning",
	"DatabankWarning",
	"EstimateWarning",
	"FitError",
	"FitWarning",
	"InputError",
	"MolpropsError",
	"MolpropsWarning",
	"NoValueError",
	"StaleError",
	"warn",
]

import os
import warnings
from pathlib import Path

# warnings point at the first line outside the package; the trailing
# separator keeps out sibling folders, e.g. molprops_old
PACKAGE = str(Path(__file__).parent) + os.sep


class MolpropsError(Exception):
	"""
	Base of the molprops errors.
	"""


class InputError(MolpropsError, ValueError):
	"""
	A wrong key, type or shape given to molprops.
	"""


class NoValueError(MolpropsError, ValueError):
	"""
	No data, databank value or estimate where one is needed.
	"""


class FitError(MolpropsError, ValueError):
	"""
	A fit that cannot be done, or a value outside its range.
	"""


class StaleError(MolpropsError, ValueError):
	"""
	A kept Fit whose molecule data changed since.
	"""


class MolpropsWarning(UserWarning):
	"""
	Base of the molprops warnings.
	"""


class DataWarning(MolpropsWarning):
	"""
	Measured values that contradict each other.
	"""


class DatabankWarning(MolpropsWarning):
	"""
	A databank source missing, or without a value at T.
	"""


class EstimateWarning(MolpropsWarning):
	"""
	An estimate that is approximate, missing or not finite.
	"""


class FitWarning(MolpropsWarning):
	"""
	A fit that is poor, unconverged or at a search bound.
	"""


def warn(message: str, category: type[MolpropsWarning]) -> None:
	"""
	Warn at the caller's line outside the molprops package.
	"""
	warnings.warn(message, category, skip_file_prefixes=(PACKAGE,))
