# molprops - Quick Physical Property Estimator

![Python](https://img.shields.io/badge/python-3.12%2B-blue)
![License](https://img.shields.io/badge/license-PolyForm%20Strict%201.0.0-informational)
![Status](https://img.shields.io/badge/status-active-success)
![Dependencies](https://img.shields.io/badge/deps-RDKit%20%7C%20ugropy%20%7C%20chemicals-important)

A **property table for any pure compound**, from its SMILES string alone. `molprops` fills 30 physical properties: critical constants, vapour pressure, densities, heat capacities, viscosities, thermal conductivities, surface tension and more. Each value comes with its unit and its source: your own measurement, a databank, or an estimate from the structure.

It is a Python package, and also a web page that runs the same code in your browser. You can use the web page at <https://alandella.github.io/molprops/>

---

## Logo

<div align="center">
<img src="https://raw.githubusercontent.com/alandella/molprops/main/assets/logo.svg" alt="molprops logo" width="400" style="background-color:#E7E9EF; padding: 24px; border-radius: 6px;">
</div>

## Methodology

Every property is one row of a table, with up to three values side by side:

| Column | Where it comes from | Filled by |
|---|---|---|
| `Data` | Your own measurements | `add_data` |
| `DB Data` | The databank of `chemicals`, installed offline | `add_dbdata` |
| `Est Data` | Group contributions and corresponding states | `add_estimate` |

1. **Structure:** RDKit reads the SMILES, `ugropy` finds Abdulelah-Gani and Joback groups.
2. **Constants:** the groups give the critical and formation properties, `T_nb` and `T_m`.
3. **Temperature-dependent properties:** corresponding-states methods use those constants.
4. **Best value first:** inputs come from your data, then the databank, then the estimates.

A better input improves everything that follows from it. When you change a value or a temperature, the databank values and the estimates follow by themselves.

The methods, their equations and their references are in the [`docs`](https://github.com/alandella/molprops/tree/main/docs) folder.

> [!IMPORTANT]
> **One measured normal boiling point is the most valuable input.** Without it, every property inherits the error of a group-contribution `T_nb` (mean error about 14 K, outliers above 50 K). With it, the median error of the vapour pressure at 298.15 K falls from 27% to 6%, over 276 compounds of the databank.

---

## Features

- **30 properties**: critical, vapour-liquid, volumetric, thermochemical and transport
- **Traceable values**: each one names its databank table or its estimation method
- **Alternative methods**: the preferred one fills the table, `calc_all` lists them all
- **Any temperature**: one for the whole table, or a separate one for each measurement
- **Phase check**: at 1 atm, liquid values only below the boiling point, vapour only above
- **Correlation fitting**: DIPPR, Wagner, Antoine and other equations, with standard errors
- **Molecular structure**: formula, molar mass, InChI, functional groups and a 2D drawing
- **Export**: CSV and JSON files in full precision, or the printed table as a text file
- **Web application**: the same calculations in your browser, for several molecules at once

---

## Installation

`molprops` needs Python 3.12 or later. To try it without installing anything, use the [web page](https://alandella.github.io/molprops/).

### 1. Package installation

```bash
pip install molprops
```

Or the latest version from GitHub:

```bash
pip install git+https://github.com/alandella/molprops.git
```

### 2. Verification

```bash
python -c "import molprops; print(molprops.__version__)"
```

---

## Quickstart

1. Create a molecule and give it a SMILES string.
2. Look its properties up in the databank.
3. Estimate them from the structure.
4. Print the table.

```python
from molprops import Molecule

ethanol = Molecule("Ethanol")
ethanol.from_smiles("CCO")
ethanol.add_dbdata("all")      # databank values
ethanol.add_estimate("all")    # estimates
ethanol.print_data()
```

**Output:**

```text
molprops v0.1.0

Ethanol (CAS 64-17-5)
------------------------------------------------------------------------------------------
Property   T [K]      DB Data     Est Data  Unit       DB Source   Est Method
------------------------------------------------------------------------------------------
T_c          ***       514.71       520.17  K          HEOS        JOBACK_TNB
P_c          ***   6.2680e+06   5.5744e+06  Pa         HEOS        ABDULELAH_GANI
v_c          ***   1.6863e-04   1.6287e-04  m3/mol     HEOS        ABDULELAH_GANI
Z_c          ***   2.4699e-01   2.4699e-01  NONE       HEOS        DEFINITION
omega        ***     0.646000     0.644853  NONE       HEOS        LEE_KESLER
T_nb         ***       351.57       337.54  K          HEOS        JOBACK
T_m          ***       159.05       173.12  K          OPEN_NTBKM  JOBACK
P_sat     298.15   7.9241e+03   7.5222e+03  Pa         PERRY       RIEDEL_PLANK_MILLER
Dh_ev     298.15   4.2542e+04   4.2078e+04  J/mol      PERRY       VETERE+WATSON
phi_sat   298.15          ***   9.9740e-01  NONE       ***         PENG_ROBINSON
phi_l     298.15          ***   7.8681e-02  NONE       ***         PENG_ROBINSON
phi_v     298.15          ***   9.6498e-01  NONE       ***         PENG_ROBINSON
v_ls      298.15   5.8620e-05   5.8620e-05  m3/mol     PERRY       RACKETT
v_vs      298.15          ***   3.2869e-01  m3/mol     ***         PENG_ROBINSON
v_l       298.15          ***   5.8618e-05  m3/mol     ***         COSTALD
v_v       298.15          ***          ***  m3/mol     ***         ***
rho_ls    298.15   7.8589e+02   7.8589e+02  kg/m3      PERRY       INVERSE_V
rho_vs    298.15          ***   1.4016e-01  kg/m3      ***         INVERSE_V
rho_l     298.15          ***   7.8592e+02  kg/m3      ***         INVERSE_V
rho_v     298.15          ***          ***  kg/m3      ***         ***
Dh0_f     298.15  -2.3457e+05  -2.3496e+05  J/mol      ATCT_G      ABDULELAH_GANI
Dg0_f     298.15  -1.6790e+05  -1.6557e+05  J/mol      CRC         ABDULELAH_GANI
Cp_ig     298.15   6.5295e+01   6.4621e+01  J/(mol K)  TRC         JOBACK
Cp_l      298.15   1.1234e+02   1.5980e+02  J/(mol K)  PERRY       JOBACK+ROWLINSON_POLING
Cp_g      298.15          ***          ***  J/(mol K)  ***         ***
mu_l      298.15   1.0774e-03   1.0013e-03  Pa s       PERRY       JOBACK
mu_g      298.15          ***          ***  Pa s       ***         ***
k_l       298.15   1.6809e-01   1.8844e-01  W/(m K)    PERRY       SATO_RIEDEL
k_g       298.15          ***          ***  W/(m K)    ***         ***
sigma     298.15   2.1884e-02   2.2448e-02  N/m        MULERO      SASTRI_RAO
------------------------------------------------------------------------------------------
```

> [!NOTE]
> The empty `Data` column, for your own values, is left out here to save space. `***` marks a missing value, and `NONE` a property without unit. The vapour rows are empty because ethanol is a liquid at 298.15 K and 1 atm; an `EstimateWarning` says so.

---

## Usage

> [!WARNING]
> **Estimates are not measurements.** Some are far off, above all for very small molecules, silanes, diols and long chains, and `molprops` does not tell you which. Check them against measured data before using them for design or safety.

### User-supplied data

A constant takes a number. A property that depends on temperature takes a pair, `(T [K], value)`. `ethanol` is the molecule of the [Quickstart](#quickstart):

```python
ethanol.add_data({
	"T_nb": 351.4,                  # K
	"mu_l": (298.15, 1.07e-3),      # at 298.15 K, Pa s
})
```

> [!NOTE]
> All values are in SI units, with molar mass in g/mol: kelvin and not °C, pascal and not bar, J/mol and not kJ/mol. A wrong unit is not detected.

### Data retrieval

`ethanol` is the molecule of the [Quickstart](#quickstart), with the data of [User-supplied data](#user-supplied-data):

```python
row = ethanol.get_data("mu_l")      # the whole row, as a dictionary

print(ethanol.get_best("mu_l"))     # the best value
print(row["DB Data"])               # one column of the row
print(row["DB Source"])
```

**Output:**

```text
0.00107
0.0010774308462863267
PERRY
```

The best value is your data, else the databank, else the estimate.

### Temperature of evaluation

`ethanol` is the molecule of the [Quickstart](#quickstart):

```python
ethanol.set_temperature(350.0)    # every row that depends on T
print(ethanol.get_best("P_sat"))
```

**Output:**

```text
95637.36940217325
```

> [!NOTE]
> A measured value stays at its own temperature: `set_temperature` does not move it. `get_data(key)` shows the T of each row.

### Compounds with limited data

For Cyrene, a solvent, the databank has one value from outside, the boiling point; the few others are estimates. `molprops` fills the rest:

```python
from molprops import Molecule

cyrene = Molecule("Cyrene")
cyrene.from_smiles("C1CC(=O)[C@@H]2OC[C@H]1O2")
cyrene.add_dbdata("all")
cyrene.add_estimate("all")

print(cyrene.estimate.calc("P_sat", 400.0))

# every method, the preferred first
for value, method in cyrene.estimate.calc_all("Dh_ev", 298.15):
	print(f"{value:.1f}  {method}")

# the groups found by one method
print(cyrene.estimate.groups["JOBACK"])
```

**Output:**

```text
(3990.1962892550405, 'RIEDEL_PLANK_MILLER')
60199.8  VETERE+WATSON
61631.9  CHEN+WATSON
62695.5  RIEDEL+WATSON
51775.9  JOBACK+WATSON
{'ring-CH2-': 3, 'ring>CH-': 2, '-O- (ring)': 2, '>C=O (ring)': 1}
```

If a compound is not in the databank, `add_dbdata` raises `NoValueError`: leave it out, and give the boiling point with `add_data` if you know it.

> [!TIP]
> Compare the methods with `calc_all` when there is no measured value: if they are far apart, trust the estimate less. They can also agree and all be wrong.

### Fitting of correlations

The estimated curve becomes the coefficients of a databank equation, here DIPPR 101 as in Perry's handbook:

```python
from molprops import Molecule

cyrene = Molecule("Cyrene")
cyrene.from_smiles("C1CC(=O)[C@@H]2OC[C@H]1O2")
cyrene.add_dbdata("all")
cyrene.add_estimate("all")

for name, value in cyrene.fit.get_coefficients("P_sat", "PERRY").items():
	print(f"{name:8} {value:.6g}")

print(cyrene.fit.calc("P_sat", "PERRY", 400.0))
```

**Output:**

```text
C1       78.4962
C2       -9794.23
C3       -7.63331
C4       3.11525e-17
C5       5.64234
Tmin     298.15
Tmax     729.027
max_dev  0.00177628
(3987.3805709565213, 'PERRY')
```

With the same `cyrene`, `print_results` adds the errors of the coefficients and the quality of the fit:

```python
cyrene.fit.print_results("P_sat", "PERRY")
```

**Output:**

```text
molprops v0.1.0

Cyrene (CAS 53716-82-8)
P_sat fit, PERRY (dippr.EQ101)

T_range   : [298.15, 729.03] K
converged : yes
points    :  51
params    :   5
dof       :  46
methods   : RIEDEL_PLANK_MILLER
--------------------------------------------------------------
Parameter        Value   Std error  95% interval
--------------------------------------------------------------
C1          7.8496e+01  2.4379e-01  [ 7.8005e+01,  7.8987e+01]
C2         -9.7942e+03  1.2017e+01  [-9.8184e+03, -9.7700e+03]
C3         -7.6333e+00  3.5845e-02  [-7.7055e+00, -7.5612e+00]
C4          3.1153e-17  2.0177e-17  [-9.4614e-18,  7.1766e-17]
C5          5.6423e+00  9.5327e-02  [ 5.4505e+00,  5.8342e+00]
--------------------------------------------------------------
Stat     Value              Stat      Value
--------------------------------------------------------------
R2       0.999999           adj. R2   0.999999
RMSE     1.1896e+03 Pa      MAE       5.0878e+02 Pa
AAD      0.074%             max|dev|  0.178%
AIC      732.30             BIC       741.96
--------------------------------------------------------------

log generated at 2026-12-29 01:38:57
```

> [!IMPORTANT]
> The quality of the fit tells how well the equation follows the estimate, not how close the estimate is to measurements.

The equations that can be fitted are listed in [`docs/fitting.md`](https://github.com/alandella/molprops/blob/main/docs/fitting.md).

### Export of the results

`ethanol` is the molecule of the [Quickstart](#quickstart):

```python
ethanol.export("CSV")
ethanol.export("JSON", "results/ethanol")
ethanol.print_data("ethanol.log")
ethanol.draw_structure("ethanol.png")
```

**Files written:**

```text
Ethanol_20261229_T013815.csv
results/ethanol_20261229_T013815.json
ethanol_00.log
ethanol.png
```

- **CSV**: the table, one row per property; a missing value is an empty cell.
- **JSON**: the table and the description of the molecule; a missing value is `null`.
- **Full precision**: the values are not rounded as in the printed table.
- **File name**: the name of the molecule if you give none, or `molecule` if it has no name.
- **Characters**: those that Windows does not allow in a file name become `_`.

The description in the JSON file has the name, SMILES, formula, molar mass, InChI, InChIKey, CAS number, functional groups, chemical type and the groups used by the estimates.

> [!NOTE]
> Exports, tables and fits never overwrite a file: a number is added to the name instead. `draw_structure` does overwrite.

### Web application

Open <https://alandella.github.io/molprops/>. There is nothing to install: the first visit takes a moment while Python and the packages download, then the calculations run in your browser.

| Action | How |
|---|---|
| Describe a molecule | Type its name and SMILES on the **Molecule** page |
| Add a measurement | Click **Add input value** |
| Fill the table | Click **Load database data**, then **Estimate properties** |
| Change the temperature | Type it in the **Evaluation** box above the table |
| Compare the methods | Click **+N** beside an estimation method |
| Fit a correlation | Choose a property on the **Fitting** page |
| Work on several molecules | Click **Add molecule** and switch between them |
| Save the results | Click an **Export** button, for CSV or JSON |

> [!WARNING]
> **Nothing is stored.** Reloading or closing the page clears every molecule. Export your tables first.

---

## API reference

### `Molecule`

| Command | What it does |
|---|---|
| `Molecule(name)` | Creates a molecule; the name is optional |
| `from_smiles(smiles)` | Sets the structure and clears the table |
| `add_data({key: value})` | Stores your measurements |
| `add_dbdata(key, method)` | Looks up one property, or `"all"` |
| `add_estimate(key)` | Estimates one property, or `"all"` |
| `set_temperature(T)` | Sets the T of every row without your data |
| `get_best(key, estimated)` | Gives the best value of a property |
| `get_data(key)` | Copies one row, or the table with `"all"` |
| `check_phase(key, T)` | Tells if the phase exists at T and 1 atm |
| `print_data(filename)` | Prints the table |
| `export(filetype, filename)` | Writes `"CSV"` or `"JSON"`, returns the path |
| `draw_structure(path, size)` | Draws the 2D structure, `(300, 300)` pixels |

- `method` is optional: the databank source to try first, e.g. `"PERRY"`.
- `estimated=False` leaves out the estimates: `get_best` gives `None` without other data.
- `filename` and `path` are optional: `print_data` and `draw_structure` save only if given.

It also has the attributes `smiles`, `formula`, `molweight` (g/mol), `inchi`, `inchikey`, `cas` (after `add_dbdata`), `functional_groups`, `chemical_type`, `mol` (the RDKit molecule) and `data` (the table).

### `molecule.estimate`

| Command | What it does |
|---|---|
| `calc(key, T, P)` | Gives `(value, method)`, or `None` without a value |
| `calc_all(key, T, P)` | Lists `(value, method)` of every method |
| `groups` | The groups of the molecule, by method |

`T` is 298.15 K and `P` is 101325 Pa unless you give them.

### `molecule.fit`

Available after `add_estimate`.

| Command | What it does |
|---|---|
| `get_coefficients(key, source, T_range)` | Coefficients, range and largest deviation |
| `calc(key, source, T, T_range)` | `(value, source)`, or `None` outside the range |
| `get_results(key, source, T_range)` | A `FitResults`, with errors and statistics |
| `print_results(key, source, T_range)` | Prints them; `filename` saves them too |

`T_range` is `(T_min, T_max)` in K, and is optional. After you change the data, use `molecule.fit` again: a fit kept in a variable raises `StaleError`.

### Properties

| Group | Keys |
|---|---|
| Critical | `T_c`, `P_c`, `v_c`, `Z_c`, `omega` |
| Vapour-liquid | `T_nb`, `T_m`, `P_sat`, `Dh_ev`, `phi_sat`, `phi_l`, `phi_v` |
| Volumetric | `v_ls`, `v_vs`, `v_l`, `v_v`, `rho_ls`, `rho_vs`, `rho_l`, `rho_v` |
| Thermochemical | `Dh0_f`, `Dg0_f`, `Cp_ig`, `Cp_l`, `Cp_g` |
| Transport | `mu_l`, `mu_g`, `k_l`, `k_g`, `sigma` |

The table is at 1 atm: liquid rows have values only below the boiling point, and vapour rows only from it up. The fugacity coefficients `phi_l` and `phi_v` are the exception, as both can exist on either side. Names, units and methods are in [`docs/estimate.md`](https://github.com/alandella/molprops/blob/main/docs/estimate.md).

### Errors and warnings

Every error is a `MolpropsError` and also a `ValueError`; every warning is a `MolpropsWarning` and also a `UserWarning`. An error leaves the table as it was.

| Class | Meaning |
|---|---|
| `InputError` | A wrong key, type, shape or SMILES |
| `NoValueError` | No structure, or no value where one is needed |
| `FitError` | A fit that cannot be done |
| `StaleError` | A fit kept after the data changed |
| `DataWarning` | Measured values that contradict each other |
| `DatabankWarning` | A source without a value at that temperature |
| `EstimateWarning` | An estimate that is missing or approximate |
| `FitWarning` | A fit that is poor, or on a narrower range |

Each warning points at your own line of code. To silence one kind, or to turn them all into errors:

```python
import warnings
from molprops import EstimateWarning, MolpropsWarning

warnings.simplefilter("ignore", EstimateWarning)
warnings.simplefilter("error", MolpropsWarning)
```

On the command line only `-W error::UserWarning` works, for all user warnings: Python reads `-W` before it can import `molprops`.

> [!NOTE]
> Your values are never limited: only their type, their shape, the sign of a temperature in K and the contradictions above are checked, not whether a value is realistic.

---

## Documentation

The [`docs`](https://github.com/alandella/molprops/tree/main/docs) folder explains every number that `molprops` gives. The **Docs** page of the web page shows the same files.

| File | What it covers |
|---|---|
| [`docs/estimate.md`](https://github.com/alandella/molprops/blob/main/docs/estimate.md) | Every property, its unit, methods and references |
| [`docs/databank.md`](https://github.com/alandella/molprops/blob/main/docs/databank.md) | The databank and its sources |
| [`docs/fitting.md`](https://github.com/alandella/molprops/blob/main/docs/fitting.md) | The equations and the quality of the fit |

---

## Dependencies

Installed automatically with `molprops`:

| Package | Needs | Tested with | Used for |
|---|---|---|---|
| [RDKit](https://www.rdkit.org/) | any | 2026.9.1 | SMILES, structure and drawing |
| [ugropy](https://github.com/ipqa-research/ugropy) | ≥ 3.2.6 | 3.2.6 | Groups and their contributions |
| [chemicals](https://github.com/CalebBell/chemicals) | ≥ 1.5.2 | 1.5.2 | Databank and correlations |
| [thermo](https://github.com/CalebBell/thermo) | ≥ 0.6.1 | 0.6.1 | Peng-Robinson, functional groups |
| [NumPy](https://numpy.org/) | any | 1.26.3 | Arrays of the fits |
| [SciPy](https://scipy.org/) | any | 1.11.4 | Solvers and statistics of the fits |

---

## Contributing

Bug reports and suggestions are welcome: please open an issue. Pull requests are not accepted, as the licence does not allow changes to the code.

---

## License

Distributed under the **PolyForm Strict License 1.0.0**: free to use for any noncommercial purpose, but not to change or redistribute. See the [`LICENSE`](https://github.com/alandella/molprops/blob/main/LICENSE) file for the full terms.

The libraries and fonts in `web/vendor` are by other authors and keep their own licences.

&copy; 2026 Andrea Giuseppe Landella
