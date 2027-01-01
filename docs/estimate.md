# molprops - Estimation methods

This file details how `molprops` estimates every property of its data table, with the reference for each method. It follows [`src/molprops/estimate.py`](https://github.com/alandella/molprops/blob/main/src/molprops/estimate.py), one chapter per group of properties, in the order of `PROPERTIES`. Each property is described in the same way, set out at the end of [section 3](#3-evaluation-procedure): its methods in the order they are tried, then a table that links each Est Method label to the documentation of its function, where its equations are. Only the equations `molprops` computes itself are written out here. The way the estimates are combined with your data and the databank is described in the [README](../README.md#methodology) and in [section 3](#3-evaluation-procedure); fitting databank correlations to the estimates is described in [fitting.md](fitting.md).

- **Values computed by [`chemicals`](https://github.com/CalebBell/chemicals), [`thermo`](https://github.com/CalebBell/thermo) or [`ugropy`](https://github.com/ipqa-research/ugropy)** are given as the Python call `molprops` makes, with the arguments it passes. The equations and constants behind those calls are in the [chemicals documentation](https://chemicals.readthedocs.io/), the [thermo documentation](https://thermo.readthedocs.io/) and the [ugropy repository](https://github.com/ipqa-research/ugropy).
- **Values `molprops` computes itself** (definitions, blends and the re-implemented methods) are given as equations.

The calls were checked against chemicals 1.5.2, thermo 0.6.1 and ugropy 3.2.6.

## Contents

1. [Properties](#1-properties)
2. [Nomenclature and units](#2-nomenclature-and-units)
3. [Evaluation procedure](#3-evaluation-procedure)
4. [Critical properties](#4-critical-properties)
5. [Vapour-liquid equilibrium](#5-vapour-liquid-equilibrium)
6. [Volumetric properties](#6-volumetric-properties)
7. [Thermochemical properties](#7-thermochemical-properties)
8. [Transport properties](#8-transport-properties)
9. [Summary of the methods](#9-summary-of-the-methods)
10. [References](#10-references)

---

## 1. Properties

The rows of the data table, in the order of `PROPERTIES`. The symbols mirror the keys. A **scalar** property has one value per compound. A **point** property depends on temperature: its estimate is computed at the T of its row, else at 298.15 K, and always at 1 atm.

| Key | Symbol | Property | Unit | Type |
|---|---|---|---|---|
| `T_c` | $T_c$ | critical temperature | K | scalar |
| `P_c` | $P_c$ | critical pressure | Pa | scalar |
| `v_c` | $v_c$ | critical molar volume | m3/mol | scalar |
| `Z_c` | $Z_c$ | critical compressibility factor | NONE | scalar |
| `omega` | $\omega$ | acentric factor | NONE | scalar |
| `T_nb` | $T_{nb}$ | normal boiling point | K | scalar |
| `T_m` | $T_m$ | melting point | K | scalar |
| `P_sat` | $P_{sat}$ | vapour pressure | Pa | point |
| `Dh_ev` | $\Delta h_{ev}$ | molar enthalpy of evaporation | J/mol | point |
| `phi_sat` | $\varphi_{sat}$ | fugacity coefficient of the saturated vapour, at $P_{sat}$ | NONE | point |
| `phi_l` | $\varphi_l$ | liquid fugacity coefficient | NONE | point |
| `phi_v` | $\varphi_v$ | vapour fugacity coefficient | NONE | point |
| `v_ls` | $v_{ls}$ | saturated liquid molar volume | m3/mol | point |
| `v_vs` | $v_{vs}$ | saturated vapour molar volume | m3/mol | point |
| `v_l` | $v_l$ | compressed liquid molar volume | m3/mol | point |
| `v_v` | $v_v$ | vapour molar volume | m3/mol | point |
| `rho_ls` | $\rho_{ls}$ | saturated liquid density | kg/m3 | point |
| `rho_vs` | $\rho_{vs}$ | saturated vapour density | kg/m3 | point |
| `rho_l` | $\rho_l$ | compressed liquid density | kg/m3 | point |
| `rho_v` | $\rho_v$ | vapour density | kg/m3 | point |
| `Dh0_f` | $\Delta h_f^0$ | ideal-gas enthalpy of formation, at 298.15 K | J/mol | scalar |
| `Dg0_f` | $\Delta g_f^0$ | ideal-gas Gibbs energy of formation, at 298.15 K | J/mol | scalar |
| `Cp_ig` | $C_p^{ig}$ | ideal-gas molar heat capacity | J/(mol K) | point |
| `Cp_l` | $C_p^{l}$ | liquid molar heat capacity | J/(mol K) | point |
| `Cp_g` | $C_p^{g}$ | real-gas molar heat capacity | J/(mol K) | point |
| `mu_l` | $\mu_l$ | liquid dynamic viscosity | Pa s | point |
| `mu_g` | $\mu_g$ | gas dynamic viscosity, at low pressure | Pa s | point |
| `k_l` | $k_l$ | liquid thermal conductivity | W/(m K) | point |
| `k_g` | $k_g$ | gas thermal conductivity, at low pressure | W/(m K) | point |
| `sigma` | $\sigma$ | surface tension | N/m | point |

---

## 2. Nomenclature and units

| Symbol | Meaning |
|---|---|
| $T$ | temperature, K |
| $P$ | pressure, Pa |
| $R$ | gas constant, 8.31446261815324 J/(mol K) |
| $T_r$ | reduced temperature, $T/T_c$ |
| $T_{br}$ | reduced normal boiling point, $T_{nb}/T_c$ |
| $M$ | molar mass, g/mol |
| $\alpha_s$ | similarity variable: atoms per gram of compound, $n_A/M$ (mol/g) |
| $\mu_D$ | dipole moment, debye, read from the databank (not a row of the table) |

#### Argument names

The Python calls of chapters 4 to 8 use the argument names of `chemicals`: `Tc`, `Pc`, `Vc`, `Zc`, `Tb` and `Tm` are `T_c`, `P_c`, `v_c`, `Z_c`, `T_nb` and `T_m`; `MW` is $M$ and `dipole` is $\mu_D$. `Psat(T)`, `v_ls(T)`, `Cp_ig(T)` and `mu_g(T)` are the estimates of those properties at T. All of them are defined in the set-up of [section 3](#3-evaluation-procedure).

#### Units

`molprops` works in the SI units of the table above. Every `chemicals` and `thermo` call takes and returns SI values, with `MW` in g/mol. `ugropy` returns [pint](https://pint.readthedocs.io/) quantities, which `molprops` converts to SI, e.g. `jb.critical_temperature.to("K").magnitude`. The Przedziecki-Sridhar equation is written in its original units, stated next to it.

---

## 3. Evaluation procedure

#### Data columns

Each row of the data table has your value (Data), the databank value of `chemicals` (DB Data, with its DB Source) and the `molprops` estimate (Est Data, with its Est Method). Every point row is evaluated at its own temperature: the one of your data, else 298.15 K; Data, DB Data and Est Data are all at that T, which the table always shows, also when a value is missing.

#### Calculation of the estimates

The estimates are written in the table only by [`molecule.add_estimate(key)`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L367), and estimated again for the same rows whenever the data change ([`add_data`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L241), [`add_dbdata`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L309), a direct edit), as [`add_dbdata`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L309) does for the databank: a single key fills its row, `"all"` every row, in the order of `PROPERTIES`, so that a property can use the rows above it:

```text
add_estimate(key):
    for each row of key, or of every key with "all", in the order of PROPERTIES:
        T = T of the row, else 298.15 K
        P = 1 atm
        value, method = calc(key, T, P)
        Est Data, Est Method = value, method          # or empty, if no method applies
```

A single key needs the best values of the rows it uses (e.g. $T_c$ for $P_{sat}$): without Data or DB Data for them, estimate them first, or use `"all"`. A row that fails leaves the Est columns as they were and raises `NoValueError`; rows without a usable value, and approximations such as Lucas without a dipole moment, are reported in one `EstimateWarning` per call.

#### Update of the estimates

The rows you asked for are estimated again after [`add_data`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L241), [`add_dbdata`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L309) and [`set_temperature`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L294), and after a direct edit such as `ethanol.data["T_nb"]["Data"] = 400`; the rows you never asked for stay empty. A call that is refused changes nothing. If the new data make an estimate fail, all the Est columns are dropped, and an `EstimateWarning` gives the reason. A new structure, with [`from_smiles`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L210), starts over: no row is estimated.

#### Selection of the best value

When a method needs another property, it takes its best value, [`molecule.get_best(key)`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L396):

```text
get_best(key):
    columns = Data, DB Data, Est Data
    if Est Method refines DB Source (REFINED):    # e.g. JOBACK_TNB over JOBACK
        columns = Data, Est Data, DB Data
    return the first column with a value, else raise NoValueError

get_best(key, estimated=False):
    return Data, else DB Data, else None              # measured values only
```

`REFINED`, in [`constants.py`](https://github.com/alandella/molprops/blob/main/src/molprops/constants.py), maps a databank source to the `molprops` estimates that refine it. The `JOBACK` values of `chemicals` are Joback run on its own estimated $T_{nb}$; `molprops`' `JOBACK_TNB`, Joback on a measured $T_{nb}$, is the same method with more information and is preferred. `estimated=False` is how a measured $T_{nb}$ is read.

#### Order of preference

Within each estimate, the methods are tried in the order given in each section; the first that gives a finite value (positive, for the point properties) is used, and its name is the Est Method of the row. Each property below has one subsection per method, in that order; [Summary of the methods](#9-summary-of-the-methods) collects them all:

```text
calc(key, T, P):
    if not molecule.check_phase(key, T):              # PHASES, below
        return no value                               # *** in the table
    if no T_nb for a liquid or vapour row:            # phase unknown
        return no value                               # with a note
    return the first value of _calc_<key>(T, P)       # no T_c: raises

calc_all(key, T, P):
    return every value of _calc_<key>(T, P)           # empty where calc has no value

molecule.check_phase(key, T):                         # at 1 atm
    saturation rows: T < T_c                          # no T_nb needed
    liquid rows: T < T_nb                             # the best T_nb
    vapour rows: T >= T_nb                            # T_nb < T_c
    no T_nb, T >= T_c: only the vapour rows exist     # gas only
    the others: exist

_calc_<key>(T, P):
    read the best values it needs                     # get_best(...)
    for method in the methods of the property, in order:
        value = method(T, P, best values)
        if value is finite (and positive):
            yield value, label of method              # calc stops at the first
```

#### Comparison of the methods

`calc_all` lists the values of all the methods that apply, in the same order, each with its label; the first is that of `calc`, and the table does not change:

```python
from molprops import Molecule

ethanol = Molecule("Ethanol")
ethanol.from_smiles("CCO")
ethanol.add_dbdata("all")
ethanol.add_estimate("all")

for value, method in ethanol.estimate.calc_all("Dh_ev", 298.15):
	print(f"{value:.1f}  {method}")
```

**Output:**

```text
42078.3  VETERE+WATSON
43693.8  CHEN+WATSON
45024.9  RIEDEL+WATSON
39636.3  JOBACK+WATSON
```

For $\mu_l$, whose methods depend on $T$, the value of `calc` comes first, then each method on its own at that $T$, also outside its range. In the web page, the **+N** button beside an Est Method opens the same list, with the difference of each value from DB Data, as a percentage of DB Data in the unit shown (for a temperature, it changes between K, °C and °F). Selecting another method there shows it in the table and uses it in Fitting, in the web page only: the other rows, the exported files and the Python code keep the method of `calc`, the first of the list. A smaller difference for one compound does not make a method better: the order of preference is the same for every compound, and some methods use databank values that already hold the answer (e.g. $T_{nb}$ by Ambrose-Walton from the databank $\omega$, which comes from the measured vapour pressure).

#### Phase rule

$v_{ls}$ and $v_{vs}$ are the two saturated states, on the saturation curve at $P_{sat}(T)$, at the $T$ of their row as every other property. The other volumes are at the pressure $P$ of the table, 1 atm, where a single phase is stable: the liquid ($v_l$, $\rho_l$, $C_p^{l}$, $\mu_l$, $k_l$ and $\sigma$) below $T_{nb}$; the vapour ($v_v$, $\rho_v$, $C_p^{g}$, $\mu_g$ and $k_g$) from $T_{nb}$ up. At 1 atm this is exact: $T_{nb}$ is where $P_{sat} = 1$ atm. Outside its phase a property has no value, with an `EstimateWarning`. At and above $T_c$ there is no saturation and no separate liquid or vapour root: $v_{ls}$, $v_{vs}$ and the liquid properties have no value, and $v_v = RT/P$, the ideal gas.

`PHASES`, in [`constants.py`](https://github.com/alandella/molprops/blob/main/src/molprops/constants.py), gives the phase of each row: saturation (`P_sat`, `Dh_ev`, `v_ls`, `v_vs`, `rho_ls`, `rho_vs`, `phi_sat`), liquid (`v_l`, `rho_l`, `Cp_l`, `mu_l`, `k_l`, `sigma`) and vapour (`v_v`, `rho_v`, `Cp_g`, `mu_g`, `k_g`). `phi_l` and `phi_v` are not in it: they exist wherever Peng-Robinson has their root. The databank follows the same rule: [`add_dbdata`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L309) and [`add_data`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L241) give no DB Data where [`check_phase`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L419) is false, so DB Data and Est Data agree on which rows exist at the T of the row. Where the phase is unknown (a liquid or vapour row without `T_nb` below `T_c`, a saturation row without `T_c`) the databank value is kept; the estimate of a liquid or vapour row has no value, and that of a saturation row raises, as its methods need `T_c` anyway.

#### Dependence on the data table

Every method reads its inputs with [`get_best`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L396), so [`calc`](https://github.com/alandella/molprops/blob/main/src/molprops/estimate.py#L96) gives different numbers when the table changes: after [`add_data`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L241) or [`add_dbdata`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L309), and also after [`add_estimate`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L367), whose Est Data become the best values of the rows without Data or DB Data (e.g. $T_c$ of Cyrene: the databank `JOBACK` before, `JOBACK_TNB` after, as `REFINED`). The fits call [`calc`](https://github.com/alandella/molprops/blob/main/src/molprops/estimate.py#L96), so they follow the table too. To compare numbers, use the same table.

#### Group contributions

Both group-contribution methods run once per molecule, on its RDKit `Mol`:

```python
from molprops import Molecule
from ugropy import abdulelah_gani, joback

ethanol = Molecule("Ethanol")
ethanol.from_smiles("CCO")
ethanol.add_dbdata("all")
ethanol.add_estimate("all")

ag = abdulelah_gani.get_groups(ethanol.mol, "mol")   # Abdulelah-Gani (Alshehri, 2022)
jb = joback.get_groups(ethanol.mol, "mol")           # Joback (Joback, 1987)
```

A method whose groups do not cover the molecule is skipped. `molecule.estimate.groups` gives the groups found, to check them: for ethanol `{'ABDULELAH_GANI': {'CH3': 1, 'CH2': 1, 'OH': 1}, 'JOBACK': {'-CH3': 1, '-CH2-': 1, '-OH (alcohol)': 1}}`, with `None` for a method that is skipped. Those of Abdulelah-Gani are of the first order; its corrections of second and third order are not listed. Where a measured $T_{nb}$ is known, a second Joback object is built with it, used for $T_c$. It continues the block above:

```python
Tb = ethanol.get_best("T_nb", estimated=False)
jb_Tb = joback.get_groups(ethanol.mol, "mol", normal_boiling_point=Tb)
```

#### Set-up of the Python calls

Run the two blocks above, then this one: it defines every name used in the calls of chapters 4 to 8, for ethanol at 298.15 K.

```python
import math

import chemicals
import scipy.optimize
import thermo.eos
from chemicals.vapor_pressure import Ambrose_Walton
from molprops import P_ATM, R_GAS, equations
from molprops.utils import calc_mass_density

T, P = 298.15, P_ATM

# best values of the table
Tc, Pc, Vc, Zc = [ethanol.get_best(key) for key in ("T_c", "P_c", "v_c", "Z_c")]
omega, Tm = ethanol.get_best("omega"), ethanol.get_best("T_m")

# the molecule
MW = ethanol.molweight
similarity_variable = ethanol.similarity_variable
cyclic_aliphatic = ethanol.cyclic_aliphatic
chemicaltype = ethanol.chemical_type
dipole = chemicals.dipole.dipole_moment(ethanol.cas)

# a measured point of the liquid volume, for Rackett
T_0, v_0 = ethanol.get_data("v_ls")["T [K]"], ethanol.get_data("v_ls")["DB Data"]

# estimates at any T
def Psat(T): return ethanol.estimate.calc("P_sat", T)[0]
def v_ls(T): return ethanol.estimate.calc("v_ls", T)[0]
def Cp_ig(T): return ethanol.estimate.calc("Cp_ig", T)[0]
def mu_g(T): return ethanol.estimate.calc("mu_g", T)[0]    # only from T_nb up
```

Some calls are only examples of their form for ethanol, as those for monatomic gases. `ag`, `jb` and `jb_Tb` give [pint](https://pint.readthedocs.io/) quantities, the others numbers in SI units.

#### Structure of the property sections

Chapters 4 to 8 describe every property in the same way:

1. an introduction, with the meaning of the property and its methods in order of preference;
2. one subsection per method, with its description, its **Applicability** (when it is used, and where it is weak), its Python call under the label of the method, and its **Inputs**: the best values of other rows, unless they are said to be estimated or measured;
3. **Temperature range**: where the row has an estimate at 1 atm;
4. **Method labels**: the function behind each label, and its source.

A measured value is Data, else DB Data.

---

## 4. Critical properties

The critical constants are the inputs of every corresponding-states method in the following chapters. All are estimated from the molecular structure, with the help of a measured normal boiling point where one is known. The names in the Python calls are defined in [section 3](#3-evaluation-procedure), under "Set-up of the Python calls".

### 4.1 Critical temperature, $T_c$ (K)

The temperature above which a liquid and a vapour can no longer be told apart. Three group-contribution estimates are tried in this order: Joback with a measured normal boiling point, Abdulelah-Gani, and Joback with its own estimated normal boiling point.

#### Joback with measured $T_{nb}$

Joback's critical temperature is not a free-standing estimate: it is a ratio applied to the normal boiling point ([Joback, 1987](https://doi.org/10.1080/00986448708960487)). The groups give a sum that fixes the ratio $T_c/T_{nb}$.

Joback's own $T_{nb}$, also a group sum, has a mean error of about 12 K, and that error passes straight into $T_c$. When a measured $T_{nb}$ is known (Data, else DB Data), `molprops` builds a second Joback object with it, so that the ratio is applied to the right boiling point; the typical error then falls to about 1%.

**Applicability:** a measured $T_{nb}$ is known and the Joback groups cover the whole molecule. An estimated $T_{nb}$ would only repeat the Joback method below.

```python
# JOBACK_TNB
jb_Tb.critical_temperature
```

**Inputs:** measured $T_{nb}$.

#### Abdulelah-Gani

The Abdulelah-Gani model ([Alshehri, 2022](https://doi.org/10.1002/aic.17469)) counts groups at three levels: primary groups, which cover the whole molecule, and second- and third-order groups, which correct for neighbouring and ring structures. Their contributions are summed and the sum is passed through a fixed function of each property, for $T_c$ a logarithm. It does not need $T_{nb}$, so it does not carry the error of an estimated one.

**Applicability:** the first-order groups cover the whole molecule. A group sum that is not positive gives no value.

```python
# ABDULELAH_GANI
ag.critical_temperature
```

**Inputs:** none from the table (molecular structure only).

#### Joback

The same ratio as the first method, applied to Joback's own estimated normal boiling point. It is the last resort, as it carries the full error of that estimate ([Joback, 1987](https://doi.org/10.1080/00986448708960487)).

**Applicability:** the Joback groups cover the whole molecule.

```python
# JOBACK
jb.critical_temperature
```

**Inputs:** none from the table (molecular structure only).

#### Temperature range

One value per compound, which does not depend on temperature.

#### Method labels for $T_c$

| Label | Function | Source |
|---|---|---|
| `JOBACK_TNB` | [`jb_Tb.critical_temperature`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.critical_temperature) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |
| `ABDULELAH_GANI` | [`ag.critical_temperature`](https://ipqa-research.github.io/ugropy/core/frag_classes/abdulelah_gani/abdulelah_gani_result.html#ugropy.core.frag_classes.abdulelah_gani.abdulelah_gani_result.AGaniFragmentationResult.critical_temperature) | [Alshehri, 2022](https://doi.org/10.1002/aic.17469) |
| `JOBACK` | [`jb.critical_temperature`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.critical_temperature) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |

### 4.2 Critical pressure, $P_c$ (Pa)

The vapour pressure at the critical temperature. Two group-contribution estimates are tried in this order: Abdulelah-Gani and Joback. Neither uses $T_{nb}$, and both results are converted from bar to Pa.

#### Abdulelah-Gani

The three-level group sum of section 4.1, passed through an inverse-square form ([Alshehri, 2022](https://doi.org/10.1002/aic.17469)).

**Applicability:** the first-order groups cover the whole molecule.

```python
# ABDULELAH_GANI
ag.critical_pressure
```

**Inputs:** none from the table (molecular structure only).

#### Joback

Joback's form uses the number of atoms of the molecule, hydrogens included, beside the group sum ([Joback, 1987](https://doi.org/10.1080/00986448708960487)).

**Applicability:** the Joback groups cover the whole molecule.

```python
# JOBACK
jb.critical_pressure
```

**Inputs:** none from the table (molecular structure only).

#### Temperature range

One value per compound, which does not depend on temperature.

#### Method labels for $P_c$

| Label | Function | Source |
|---|---|---|
| `ABDULELAH_GANI` | [`ag.critical_pressure`](https://ipqa-research.github.io/ugropy/core/frag_classes/abdulelah_gani/abdulelah_gani_result.html#ugropy.core.frag_classes.abdulelah_gani.abdulelah_gani_result.AGaniFragmentationResult.critical_pressure) | [Alshehri, 2022](https://doi.org/10.1002/aic.17469) |
| `JOBACK` | [`jb.critical_pressure`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.critical_pressure) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |

### 4.3 Critical volume, $v_c$ (m3/mol)

The molar volume at the critical point. Two group-contribution estimates are tried in this order: Abdulelah-Gani and Joback. Both are linear group sums, so they are the most robust of the critical estimates, and both results are converted from cm3/mol to m3/mol.

#### Abdulelah-Gani

The three-level group sum of section 4.1, in a linear form ([Alshehri, 2022](https://doi.org/10.1002/aic.17469)).

**Applicability:** the first-order groups cover the whole molecule.

```python
# ABDULELAH_GANI
ag.critical_volume
```

**Inputs:** none from the table (molecular structure only).

#### Joback

A linear group sum ([Joback, 1987](https://doi.org/10.1080/00986448708960487)).

**Applicability:** the Joback groups cover the whole molecule.

```python
# JOBACK
jb.critical_volume
```

**Inputs:** none from the table (molecular structure only).

#### Temperature range

One value per compound, which does not depend on temperature.

#### Method labels for $v_c$

| Label | Function | Source |
|---|---|---|
| `ABDULELAH_GANI` | [`ag.critical_volume`](https://ipqa-research.github.io/ugropy/core/frag_classes/abdulelah_gani/abdulelah_gani_result.html#ugropy.core.frag_classes.abdulelah_gani.abdulelah_gani_result.AGaniFragmentationResult.critical_volume) | [Alshehri, 2022](https://doi.org/10.1002/aic.17469) |
| `JOBACK` | [`jb.critical_volume`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.critical_volume) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |

### 4.4 Critical compressibility factor, $Z_c$ (NONE)

The ratio $Pv/(RT)$ at the critical point. It has one method, its definition, and no estimate of its own.

#### Definition

$Z_c$ is computed from the best values of the three rows above, so it is consistent with whatever they hold (Data, DB Data or Est Data, as [`get_best`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L396)):

```math
Z_c = \frac{P_c v_c}{R T_c}
```

Its accuracy is that of the three inputs; most organic compounds fall between 0.20 and 0.30, and a value far outside that range points to a poor $P_c$ or $v_c$.

**Applicability:** $T_c$, $P_c$ and $v_c$ have a value.

```python
# DEFINITION
Pc * Vc / (R_GAS * Tc)
```

**Inputs:** $T_c$, $P_c$, $v_c$.

#### Temperature range

One value per compound, which does not depend on temperature.

#### Method labels for $Z_c$

| Label | Function | Source |
|---|---|---|
| `DEFINITION` | [`Estimate._calc_Z_c`](https://github.com/alandella/molprops/blob/main/src/molprops/estimate.py#L177) | - |

### 4.5 Acentric factor, $\omega$ (NONE)

A measure of how far the vapour pressure of a compound is from that of a simple fluid, defined at $T_r = 0.7$. Three estimates are tried in this order: Lee-Kesler, Abdulelah-Gani and Joback.

#### Lee-Kesler

Lee and Kesler ([Lee, 1975](https://doi.org/10.1002/aic.690210313)) obtain the acentric factor from the one point every compound has, the normal boiling point, through their vapour-pressure correlation.

The result is as good as $T_{nb}$, $T_c$ and $P_c$.

**Applicability:** a measured $T_{nb}$ is known, and the result is finite.

```python
# LEE_KESLER
chemicals.acentric.LK_omega(Tb, Tc, Pc)
```

**Inputs:** measured $T_{nb}$, $T_c$, $P_c$.

#### Abdulelah-Gani

The three-level group sum of section 4.1, in a logarithmic form ([Alshehri, 2022](https://doi.org/10.1002/aic.17469)).

**Applicability:** the first-order groups cover the whole molecule.

```python
# ABDULELAH_GANI
ag.acentric_factor
```

**Inputs:** none from the table (molecular structure only).

#### Joback

Joback has no group values for $\omega$: `ugropy` applies the Lee-Kesler correlation to Joback's own $T_{nb}$, $T_c$ and $P_c$, so it inherits their errors ([Joback, 1987](https://doi.org/10.1080/00986448708960487)).

**Applicability:** the Joback groups cover the whole molecule.

```python
# JOBACK
jb.acentric_factor
```

**Inputs:** none from the table (molecular structure only).

#### Temperature range

One value per compound, which does not depend on temperature.

#### Method labels for $\omega$

| Label | Function | Source |
|---|---|---|
| `LEE_KESLER` | [`LK_omega`](https://chemicals.readthedocs.io/chemicals.acentric.html#chemicals.acentric.LK_omega) | [Lee, 1975](https://doi.org/10.1002/aic.690210313) |
| `ABDULELAH_GANI` | [`ag.acentric_factor`](https://ipqa-research.github.io/ugropy/core/frag_classes/abdulelah_gani/abdulelah_gani_result.html#ugropy.core.frag_classes.abdulelah_gani.abdulelah_gani_result.AGaniFragmentationResult.acentric_factor) | [Alshehri, 2022](https://doi.org/10.1002/aic.17469) |
| `JOBACK` | [`jb.acentric_factor`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.acentric_factor) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |

---

## 5. Vapour-liquid equilibrium

This chapter covers the transition temperatures, the saturation curve and the fugacity coefficients. The normal boiling point comes first, as most of the methods that follow depend on it. The names in the Python calls are defined in [section 3](#3-evaluation-procedure), under "Set-up of the Python calls".

### 5.1 Normal boiling point, $T_{nb}$ (K)

The temperature at which the vapour pressure is 1 atm. Two estimates are tried in this order: Joback and Ambrose-Walton. Because $T_c$, $\omega$, $P_{sat}$ and most liquid properties are built on $T_{nb}$, **one measured normal boiling point is the most valuable input**: enter it as Data whenever you have it.

#### Joback

A linear group sum ([Joback, 1987](https://doi.org/10.1080/00986448708960487)).

The mean error is about 12 K, with outliers above 50 K for large or strongly associating molecules.

**Applicability:** the Joback groups cover the whole molecule.

```python
# JOBACK
jb.normal_boiling_point
```

**Inputs:** none from the table (molecular structure only).

#### Ambrose-Walton

For molecules without Joback groups, such as phosphites, siloxanes and argon: $T_{nb}$ is the temperature at which the Ambrose-Walton vapour pressure ([Ambrose, 1989](https://doi.org/10.1351/pac198961081395)) equals 1 atm:

```math
P_{sat}^{AW}(T_{nb};\, T_c, P_c, \omega) = 101325\ \text{Pa}, \qquad 0.001\, T_c < T_{nb} < 0.999\, T_c
```

It is the same equation as the `AMBROSE_WALTON` vapour pressure, so the two agree at $T_{nb}$ by construction. Abdulelah-Gani gives $T_c$, $P_c$ and $\omega$ but no $T_{nb}$, so this is how it reaches one. On 250 databank compounds, the median error is about 1 K with measured $T_c$, $P_c$ and $\omega$, and 8 K with the Abdulelah-Gani ones (Joback: 11 K), with more outliers above 50 K than Joback: a wrong Abdulelah-Gani $T_c$ carries straight into $T_{nb}$ (siloxanes come out about 100 K low).

**Applicability:** $P_{sat}$ crosses 1 atm below $0.999\, T_c$, which it does not if, for example, $P_c$ is below 1 atm. There is no value when the root is not above a measured $T_m$ (a failed $T_c$), nor when $\omega$ is the `LEE_KESLER` estimate from a measured $T_{nb}$, which the root would only give back.

```python
# AMBROSE_WALTON
scipy.optimize.brentq(
    lambda T: Ambrose_Walton(T, Tc, Pc, omega) - 101325, 0.001 * Tc, 0.999 * Tc
)
```

**Inputs:** $T_c$, $P_c$, $\omega$; a measured $T_m$, if any.

#### Temperature range

One value per compound, which does not depend on temperature.

#### Method labels for $T_{nb}$

| Label | Function | Source |
|---|---|---|
| `JOBACK` | [`jb.normal_boiling_point`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.normal_boiling_point) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |
| `AMBROSE_WALTON` | [`Ambrose_Walton`](https://chemicals.readthedocs.io/chemicals.vapor_pressure.html#chemicals.vapor_pressure.Ambrose_Walton), solved with [`brentq`](https://docs.scipy.org/doc/scipy/reference/generated/scipy.optimize.brentq.html) | [Ambrose, 1989](https://doi.org/10.1351/pac198961081395) |

### 5.2 Melting point, $T_m$ (K)

The temperature at which the solid melts. It has one estimate, Joback. In `molprops` it is used only by the Przedziecki-Sridhar liquid dynamic viscosity (section 8.1), and as a lower limit for the temperature of the fits.

#### Joback

A linear group sum ([Joback, 1987](https://doi.org/10.1080/00986448708960487)).

Melting depends on how the molecules pack in the crystal, which groups do not capture, so $T_m$ is the least reliable of the Joback temperatures.

**Applicability:** the Joback groups cover the whole molecule.

```python
# JOBACK
jb.fusion_temperature
```

**Inputs:** none from the table (molecular structure only).

#### Temperature range

One value per compound, which does not depend on temperature.

#### Method labels for $T_m$

| Label | Function | Source |
|---|---|---|
| `JOBACK` | [`jb.fusion_temperature`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.fusion_temperature) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |

### 5.3 Vapour pressure, $P_{sat}$ (Pa)

The pressure at which the liquid and its vapour are in equilibrium. Two estimates are tried in this order: Riedel-Plank-Miller and Ambrose-Walton. Without a measured $T_{nb}$ the estimate carries the error of the estimated one, about 20% in $P_{sat}$.

#### Riedel-Plank-Miller

A reduced vapour-pressure equation with two parameters, $G$ and $k$, chosen so that the curve passes through the critical point and through $(T_{nb}, 1\text{ atm})$ ([Joback, 1987](https://doi.org/10.1080/00986448708960487)):

```math
\ln \frac{P_{sat}}{P_c} = -\frac{G}{T_r}\left[1 - T_r^2 + k (3 + T_r)(1 - T_r)^3\right], \qquad G = 0.4835 + 0.4605\, h,
```

```math
h = \frac{T_{br} \ln(P_c / 1\text{ atm})}{1 - T_{br}}, \qquad k = \frac{h/G - (1 + T_{br})}{(3 + T_{br})(1 - T_{br})^2}.
```

`molprops` evaluates it on the best $T_c$ and $P_c$ of the table, so the curve ends at the same critical point as every other estimate. ugropy's Joback version uses Joback's own $T_c$ and $P_c$ instead: for ethanol it ended at 520.2 K and 57.6 bar, against 514.7 K and 62.7 bar in the table, and reached only 0.80 $P_c$ at 0.995 $T_c$. On 80 compounds against the PERRY curves ($T_r$ = 0.5-0.95), the median error is 2.1% (Joback's: 3.0%), 1.6% at $T_r \ge 0.9$ (Joback's: 3.2%).

**Applicability:** a measured $T_{nb}$ below $T_c$ is known, and $P_c$ is above 1 atm. No groups are needed, so water is covered too.

```python
# RIEDEL_PLANK_MILLER
equations.Riedel_Plank_Miller(T, Tb, Tc, Pc)
```

**Inputs:** measured $T_{nb}$, $T_c$, $P_c$.

#### Ambrose-Walton

A corresponding-states expansion of $\ln P_r$ to second order in $\omega$ ([Ambrose, 1989](https://doi.org/10.1351/pac198961081395)).

**Applicability:** $T_c$, $P_c$ and $\omega$ have a value, whatever their origin.

```python
# AMBROSE_WALTON
chemicals.vapor_pressure.Ambrose_Walton(T, Tc, Pc, omega)
```

**Inputs:** $T_c$, $P_c$, $\omega$.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | value |
| From $T_{nb}$ to $T_c$ | value |
| From $T_c$ up | no value |

#### Method labels for $P_{sat}$

| Label | Function | Source |
|---|---|---|
| `RIEDEL_PLANK_MILLER` | [`equations.Riedel_Plank_Miller`](https://github.com/alandella/molprops/blob/main/src/molprops/equations.py#L43) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |
| `AMBROSE_WALTON` | [`Ambrose_Walton`](https://chemicals.readthedocs.io/chemicals.vapor_pressure.html#chemicals.vapor_pressure.Ambrose_Walton) | [Ambrose, 1989](https://doi.org/10.1351/pac198961081395) |

### 5.4 Enthalpy of evaporation, $\Delta h_{ev}$ (J/mol)

The enthalpy needed to evaporate one mole of liquid at saturation. Four estimates are tried in this order: Vetere, Chen, Riedel and Joback. Each gives $\Delta h_{ev}$ at one reference temperature $T_0$, the normal boiling point, and the Watson equation ([Watson, 1943](https://doi.org/10.1021/ie50400a004)) brings it to $T$, scaling it with the distance from the critical point, where it vanishes:

```math
\Delta h_{ev}(T) = \Delta h_{ev}(T_0) \left(\frac{1 - T/T_c}{1 - T_0/T_c}\right)^{0.38}
```

The label joins the two methods, as in `VETERE+WATSON`. The first three correlations are usually within a few percent of each other at the boiling point.

#### Vetere with Watson

A correlation of $\Delta h_{ev}(T_{nb})$ in $T_{nb}$, $T_c$ and $P_c$ ([Vetere, 1995](https://doi.org/10.1016/0378-3812(94)02627-D)). It is called with the default $F = 1$ of `chemicals`, without the correction for alcohols.

**Applicability:** $T_{nb}$ is below $T_c$, and the correlation gives a positive result.

```python
# VETERE+WATSON
Dh_nb = chemicals.phase_change.Vetere(Tb, Tc, Pc)
chemicals.phase_change.Watson(T, Dh_nb, Tb, Tc)
```

**Inputs:** $T_{nb}$, $T_c$, $P_c$.

#### Chen with Watson

A correlation of $\Delta h_{ev}(T_{nb})$ in the same three quantities ([Poling, 2001](https://doi.org/10.1036/0070116822)).

**Applicability:** $T_{nb}$ is below $T_c$, and the correlation gives a positive result.

```python
# CHEN+WATSON
Dh_nb = chemicals.phase_change.Chen(Tb, Tc, Pc)
chemicals.phase_change.Watson(T, Dh_nb, Tb, Tc)
```

**Inputs:** $T_{nb}$, $T_c$, $P_c$.

#### Riedel with Watson

A correlation of $\Delta h_{ev}(T_{nb})$ in the same three quantities ([Poling, 2001](https://doi.org/10.1036/0070116822)).

**Applicability:** $T_{nb}$ is below $T_c$, and the correlation gives a positive result.

```python
# RIEDEL+WATSON
Dh_nb = chemicals.phase_change.Riedel(Tb, Tc, Pc)
chemicals.phase_change.Watson(T, Dh_nb, Tb, Tc)
```

**Inputs:** $T_{nb}$, $T_c$, $P_c$.

#### Joback with Watson

A linear group sum ([Joback, 1987](https://doi.org/10.1080/00986448708960487)). It belongs to Joback's own boiling point $T_{nb}^{jb}$, not to the one in the table, so the Watson equation starts from that temperature.

**Applicability:** the Joback groups cover the whole molecule, the group sum is positive and $T_{nb}^{jb}$ is below $T_c$. It is the only method left when $T_{nb}$ is not below $T_c$.

```python
# JOBACK+WATSON
Dh_jb = jb.vaporization_enthalpy.to("J/mol").magnitude
Tb_jb = jb.normal_boiling_point.to("K").magnitude
chemicals.phase_change.Watson(T, Dh_jb, Tb_jb, Tc)
```

**Inputs:** $T_c$.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | value |
| From $T_{nb}$ to $T_c$ | value |
| From $T_c$ up | no value |

#### Method labels for $\Delta h_{ev}$

| Label | Function | Source |
|---|---|---|
| `VETERE+WATSON` | [`Vetere`](https://chemicals.readthedocs.io/chemicals.phase_change.html#chemicals.phase_change.Vetere) | [Vetere, 1995](https://doi.org/10.1016/0378-3812(94)02627-D) |
| `VETERE+WATSON` | [`Watson`](https://chemicals.readthedocs.io/chemicals.phase_change.html#chemicals.phase_change.Watson) | [Watson, 1943](https://doi.org/10.1021/ie50400a004) |
| `CHEN+WATSON` | [`Chen`](https://chemicals.readthedocs.io/chemicals.phase_change.html#chemicals.phase_change.Chen) | [Poling, 2001](https://doi.org/10.1036/0070116822) |
| `CHEN+WATSON` | [`Watson`](https://chemicals.readthedocs.io/chemicals.phase_change.html#chemicals.phase_change.Watson) | [Watson, 1943](https://doi.org/10.1021/ie50400a004) |
| `RIEDEL+WATSON` | [`Riedel`](https://chemicals.readthedocs.io/chemicals.phase_change.html#chemicals.phase_change.Riedel) | [Poling, 2001](https://doi.org/10.1036/0070116822) |
| `RIEDEL+WATSON` | [`Watson`](https://chemicals.readthedocs.io/chemicals.phase_change.html#chemicals.phase_change.Watson) | [Watson, 1943](https://doi.org/10.1021/ie50400a004) |
| `JOBACK+WATSON` | [`jb.vaporization_enthalpy`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.vaporization_enthalpy) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |
| `JOBACK+WATSON` | [`Watson`](https://chemicals.readthedocs.io/chemicals.phase_change.html#chemicals.phase_change.Watson) | [Watson, 1943](https://doi.org/10.1021/ie50400a004) |

### 5.5 Fugacity coefficients, $\varphi_{sat}$, $\varphi_l$ and $\varphi_v$ (NONE)

The ratio of the fugacity to the pressure, 1 for an ideal gas. It is usually below 1 for a vapour, and can be slightly above 1 for a gas well above its critical point (hydrogen at 400 K); for a liquid at 1 atm it is roughly $P_{sat}/P$. The three coefficients have one estimate, the Peng-Robinson equation of state, and no table in the databank.

#### Peng-Robinson

The exponential of $\ln\varphi$, from the residual Gibbs energy $g^R$ of a root of the Peng-Robinson equation of state ([Peng, 1976](https://doi.org/10.1021/i160057a011)):

```math
\ln\varphi = \frac{g^R(T, P)}{R T} = Z - 1 - \ln(Z - B) - \frac{A}{2\sqrt{2}\,B} \ln\frac{Z + (1 + \sqrt{2})\,B}{Z + (1 - \sqrt{2})\,B}
```

with $Z = Pv/(RT)$, $A = a\alpha P/(RT)^2$ and $B = bP/(RT)$.

- $\varphi_{sat}$ is the vapour root at the estimated $P_{sat}$, as $v_{vs}$, below $T_c$.
- $\varphi_l$ is the liquid root at 1 atm, wherever it exists below $T_c$.
- $\varphi_v$ is the vapour root at 1 atm, wherever it exists. Above $T_c$ there is one root only, and it is used also where `thermo` calls it a liquid.

Unlike the other liquid and vapour rows, $\varphi_l$ and $\varphi_v$ do not stop at $T_{nb}$: over a wide range Peng-Robinson has both roots at 1 atm, and both rows have a value. The stable phase is the one with the lower $\varphi$, the other is metastable: the liquid below the boiling point, the vapour above it.

The estimated $P_{sat}$ is not the saturation pressure of Peng-Robinson, where the two roots have the same $\varphi$. So $\varphi_l$ and $\varphi_v$ are equal at the boiling point of Peng-Robinson, close to $T_{nb}$ but not exactly there. Peng-Robinson knows nothing of association: for the vapour of carboxylic acids, which form dimers, $\varphi$ is too close to 1.

**Applicability:** the equation has the root of the phase at $T$ and $P$. The other root is never used in its place.

```python
# PENG_ROBINSON
math.exp(thermo.eos.PR(Tc=Tc, Pc=Pc, omega=omega, T=T, P=Psat(T)).lnphi_g)  # phi_sat
math.exp(thermo.eos.PR(Tc=Tc, Pc=Pc, omega=omega, T=T, P=P).lnphi_l)        # phi_l
math.exp(thermo.eos.PR(Tc=Tc, Pc=Pc, omega=omega, T=T, P=P).lnphi_g)        # phi_v
```

**Inputs:** $T_c$, $P_c$, $\omega$; for $\varphi_{sat}$ also $P_{sat}$ estimated at $T$.

#### Temperature range

| T of the row | $\varphi_{sat}$ | $\varphi_l$ | $\varphi_v$ |
|---|---|---|---|
| Below $T_{nb}$ | value | where the root exists | where the root exists |
| From $T_{nb}$ to $T_c$ | value | where the root exists | where the root exists |
| From $T_c$ up | no value | no value | value |

#### Method labels for $\varphi_{sat}$, $\varphi_l$ and $\varphi_v$

| Label | Function | Source |
|---|---|---|
| `PENG_ROBINSON` | [`PR(...).lnphi_g`, `PR(...).lnphi_l`](https://thermo.readthedocs.io/thermo.eos.html#thermo.eos.PR) | [Peng, 1976](https://doi.org/10.1021/i160057a011) |

---

## 6. Volumetric properties

The molar volumes are estimated, and the densities follow from them. $v_{ls}$ and $v_{vs}$ are the two saturated states, at $P_{sat}(T)$; $v_l$ and $v_v$ are the liquid and the vapour at the pressure of the table, 1 atm. The names in the Python calls are defined in [section 3](#3-evaluation-procedure), under "Set-up of the Python calls".

### 6.1 Saturated liquid volume, $v_{ls}$ (m3/mol)

The molar volume of the liquid in equilibrium with its vapour. Three estimates are tried in this order: Rackett through a measured point, Yamada-Gunn and COSTALD. All three share the shape $(1 - T_r)^{2/7}$ near the critical point; they differ in where the level comes from.

#### Rackett

The Rackett equation ([Rackett, 1970](https://doi.org/10.1021/je60047a012)) gives the saturated liquid volume from the critical point and one parameter, $Z_{RA}$.

`molprops` does not estimate $Z_{RA}$: it chooses it so that the curve passes through one measured point $(T_0, v_0)$,

```math
Z_{RA} = \left(\frac{v_0 P_c}{R T_c}\right)^{1/\left[1 + (1 - T_0/T_c)^{2/7}\right]}
```

The point is the first measured value of $v_{ls}$, $\rho_{ls}$ or $\rho_l$ with $0 < T_0 < T_c$, in that order, any Data before DB Data; a density is converted to a molar volume with $M$. The level then comes from the data and only the shape from the equation: over the Perry table, through its 298.15 K point, the median error at 0.6-0.9 $T_c$ is 0.4%, against 3.8% for Yamada-Gunn (Perry's own equation is of the Rackett form, which flatters the comparison). Estimated values are never used as the point: one bad group value would shift the whole curve.

**Applicability:** $v_{ls}$, $\rho_{ls}$ or $\rho_l$ has a measured value at a temperature below $T_c$.

```python
# RACKETT
Z_RA = equations.Rackett_parameter(T_0, v_0, Tc, Pc)
chemicals.volume.Rackett(T, Tc, Pc, Z_RA)
```

**Inputs:** $T_c$, $P_c$; the measured $v_{ls}$, $\rho_{ls}$ or $\rho_l$.

#### Yamada-Gunn

The Rackett form with $Z_{RA}$ correlated linearly with the acentric factor ([Yamada, 1973](https://doi.org/10.1021/je60057a006)).

It needs no volume at all, and is the usual choice without data.

**Applicability:** $T_c$, $P_c$ and $\omega$ have a value. It is less accurate for strongly polar or associating liquids.

```python
# YAMADA_GUNN
chemicals.volume.Yamada_Gunn(T, Tc, Pc, omega)
```

**Inputs:** $T_c$, $P_c$, $\omega$.

#### COSTALD

The corresponding-states liquid density of Hankinson and Thomson ([Hankinson, 1979](https://doi.org/10.1002/aic.690250412)), a two-term expansion in $\omega$ scaled by a characteristic volume, here $v_c$.

The original method uses a fitted characteristic volume and the SRK acentric factor; `molprops` passes $v_c$ and $\omega$, the usual approximation without them.

**Applicability:** the correlation is valid for $0.25 < T_r < 0.95$; `molprops` does not stop it outside.

```python
# COSTALD
chemicals.volume.COSTALD(T, Tc, Vc, omega)
```

**Inputs:** $T_c$, $v_c$, $\omega$.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | value |
| From $T_{nb}$ to $T_c$ | value |
| From $T_c$ up | no value |

#### Method labels for $v_{ls}$

| Label | Function | Source |
|---|---|---|
| `RACKETT` | [`utils.fit_rackett`](https://github.com/alandella/molprops/blob/main/src/molprops/utils.py#L145) | - |
| `RACKETT` | [`Rackett`](https://chemicals.readthedocs.io/chemicals.volume.html#chemicals.volume.Rackett) | [Rackett, 1970](https://doi.org/10.1021/je60047a012) |
| `YAMADA_GUNN` | [`Yamada_Gunn`](https://chemicals.readthedocs.io/chemicals.volume.html#chemicals.volume.Yamada_Gunn) | [Yamada, 1973](https://doi.org/10.1021/je60057a006) |
| `COSTALD` | [`COSTALD`](https://chemicals.readthedocs.io/chemicals.volume.html#chemicals.volume.COSTALD) | [Hankinson, 1979](https://doi.org/10.1002/aic.690250412) |

### 6.2 Compressed liquid volume, $v_l$ (m3/mol)

The molar volume of the liquid at 1 atm. It has one estimate, the Thomson-Brobst-Hankinson extension of COSTALD to compressed liquids.

#### COSTALD for compressed liquids

The liquid at $P$ is compressed from the saturated liquid at $P_{sat}$ by a Tait-type correction in $\ln(P/P_{sat})$, whose two parameters are generalized in $T_r$ and $\omega$ ([Thomson, 1982](https://doi.org/10.1002/aic.690280420)).

`Psat(T)` and `v_ls(T)` are the `molprops` estimates of $P_{sat}$ and $v_{ls}$ at the same $T$, not the table values. At 1 atm and below $T_{nb}$, $P > P_{sat}$ and the liquid is only slightly compressed: $v_l$ is a little smaller than $v_{ls}$.

**Applicability:** $P_{sat}$ and $v_{ls}$ have an estimate at $T$.

```python
# COSTALD
chemicals.volume.COSTALD_compressed(T, P, Psat(T), Tc, Pc, omega, v_ls(T))
```

**Inputs:** $T_c$, $P_c$, $\omega$; $P_{sat}$ and $v_{ls}$ estimated at $T$.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | value |
| From $T_{nb}$ to $T_c$ | no value |
| From $T_c$ up | no value |

#### Method labels for $v_l$

| Label | Function | Source |
|---|---|---|
| `COSTALD` | [`COSTALD_compressed`](https://chemicals.readthedocs.io/chemicals.volume.html#chemicals.volume.COSTALD_compressed) | [Thomson, 1982](https://doi.org/10.1002/aic.690280420) |

### 6.3 Vapour volume, $v_v$ (m3/mol)

The molar volume of the vapour at 1 atm. Two estimates are tried in this order: Peng-Robinson and the perfect gas.

#### Peng-Robinson

The vapour root of the Peng-Robinson equation of state ([Peng, 1976](https://doi.org/10.1021/i160057a011)), the largest root of the cubic in $v$, with the Peng-Robinson $\alpha(T)$ in $T_r$ and $\omega$.

At 1 atm the vapour is close to ideal; the correction is largest just above $T_{nb}$.

**Applicability:** the equation has a vapour root at $T$ and $P$, below $T_c$.

```python
# PENG_ROBINSON
thermo.eos.PR(Tc=Tc, Pc=Pc, omega=omega, T=T, P=P).V_g
```

**Inputs:** $T_c$, $P_c$, $\omega$.

#### Perfect gas

The volume without any interaction between the molecules:

```math
v_v = \frac{R T}{P}
```

**Applicability:** always; it is reached when Peng-Robinson has only a liquid root, and at and above $T_c$.

```python
# PERFECT_GAS
R_GAS * T / P
```

**Inputs:** none from the table.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | no value |
| From $T_{nb}$ to $T_c$ | value |
| From $T_c$ up | value (`PERFECT_GAS`) |

#### Method labels for $v_v$

| Label | Function | Source |
|---|---|---|
| `PENG_ROBINSON` | [`PR(...).V_g`](https://thermo.readthedocs.io/thermo.eos.html#thermo.eos.PR) | [Peng, 1976](https://doi.org/10.1021/i160057a011) |
| `PERFECT_GAS` | [`utils.find_vapour_volume`](https://github.com/alandella/molprops/blob/main/src/molprops/utils.py#L116) | - |

### 6.4 Saturated vapour volume, $v_{vs}$ (m3/mol)

The molar volume of the vapour in equilibrium with the liquid. Two estimates are tried in this order: Peng-Robinson and the perfect gas, both at the estimated vapour pressure instead of $P$.

#### Peng-Robinson

The same vapour root as for $v_v$ ([Peng, 1976](https://doi.org/10.1021/i160057a011)), at $P_{sat}$, so that it is the vapour in equilibrium with $v_{ls}$.

Below $T_{nb}$, $P_{sat} < 1$ atm and $v_{vs}$ is larger than $v_v$ would be; at $T_{nb}$ the two coincide.

**Applicability:** $P_{sat}$ has an estimate at $T$, and the equation has a vapour root there.

```python
# PENG_ROBINSON
thermo.eos.PR(Tc=Tc, Pc=Pc, omega=omega, T=T, P=Psat(T)).V_g
```

**Inputs:** $T_c$, $P_c$, $\omega$; $P_{sat}$ estimated at $T$.

#### Perfect gas

The volume without any interaction between the molecules:

```math
v_{vs} = \frac{R T}{P_{sat}}
```

**Applicability:** $P_{sat}$ has an estimate at $T$; it is reached when Peng-Robinson has no vapour root.

```python
# PERFECT_GAS
R_GAS * T / Psat(T)
```

**Inputs:** $P_{sat}$ estimated at $T$.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | value |
| From $T_{nb}$ to $T_c$ | value |
| From $T_c$ up | no value |

#### Method labels for $v_{vs}$

| Label | Function | Source |
|---|---|---|
| `PENG_ROBINSON` | [`PR(...).V_g`](https://thermo.readthedocs.io/thermo.eos.html#thermo.eos.PR) | [Peng, 1976](https://doi.org/10.1021/i160057a011) |
| `PERFECT_GAS` | [`utils.find_vapour_volume`](https://github.com/alandella/molprops/blob/main/src/molprops/utils.py#L116) | - |

### 6.5 Densities, $\rho_{ls}$, $\rho_{vs}$, $\rho_l$ and $\rho_v$ (kg/m3)

The mass per unit of volume of the four states above. They have one method, the inverse of the molar volume.

#### Inverse of the molar volume

Each density is the molar mass over the volume estimate at the same $T$, with $M$ in g/mol:

```math
\rho_{ls} = \frac{M/1000}{v_{ls}},
\qquad
\rho_{vs} = \frac{M/1000}{v_{vs}},
\qquad
\rho_l = \frac{M/1000}{v_l},
\qquad
\rho_v = \frac{M/1000}{v_v}
```

The densities have no method of their own: they follow the volume, method included, so a measured density that anchors Rackett also shapes $\rho_{ls}$ and $\rho_l$ at every other $T$.

**Applicability:** the volume has an estimate at $T$.

```python
# INVERSE_V
calc_mass_density(v_ls(T), MW)
```

**Inputs:** the volume estimated at $T$; $M$.

#### Temperature range

| T of the row | $\rho_{ls}$, $\rho_{vs}$ | $\rho_l$ | $\rho_v$ |
|---|---|---|---|
| Below $T_{nb}$ | value | value | no value |
| From $T_{nb}$ to $T_c$ | value | no value | value |
| From $T_c$ up | no value | no value | value (perfect gas) |

#### Method labels for $\rho_{ls}$, $\rho_{vs}$, $\rho_l$ and $\rho_v$

| Label | Function | Source |
|---|---|---|
| `INVERSE_V` | [`utils.invert_volume`](https://github.com/alandella/molprops/blob/main/src/molprops/utils.py#L105) | - |

---

## 7. Thermochemical properties

The formation properties refer to the ideal gas at 298.15 K. The heat capacity of the ideal gas is the base of those of the liquid and of the real gas, whose labels repeat its method. The names in the Python calls are defined in [section 3](#3-evaluation-procedure), under "Set-up of the Python calls".

### 7.1 Enthalpy of formation, $\Delta h_f^0$ (J/mol)

The enthalpy of the reaction that forms the ideal gas from its elements at 298.15 K. Two group-contribution estimates are tried in this order: Abdulelah-Gani and Joback. Both results are converted from kJ/mol to J/mol.

#### Abdulelah-Gani

The three-level group sum of section 4.1, plus a constant ([Alshehri, 2022](https://doi.org/10.1002/aic.17469)).

The second- and third-order groups correct the first-order sum for neighbouring groups and rings.

**Applicability:** the first-order groups cover the whole molecule.

```python
# ABDULELAH_GANI
ag.ig_formation_enthalpy
```

**Inputs:** none from the table (molecular structure only).

#### Joback

A linear group sum ([Joback, 1987](https://doi.org/10.1080/00986448708960487)).

**Applicability:** the Joback groups cover the whole molecule.

```python
# JOBACK
jb.ig_enthalpy_formation
```

**Inputs:** none from the table (molecular structure only).

#### Temperature range

One value per compound, in the standard state: the row always has T [K] = 298.15 (`STANDARD_STATE`), whatever T the other rows have.

#### Method labels for $\Delta h_f^0$

| Label | Function | Source |
|---|---|---|
| `ABDULELAH_GANI` | [`ag.ig_formation_enthalpy`](https://ipqa-research.github.io/ugropy/core/frag_classes/abdulelah_gani/abdulelah_gani_result.html#ugropy.core.frag_classes.abdulelah_gani.abdulelah_gani_result.AGaniFragmentationResult.ig_formation_enthalpy) | [Alshehri, 2022](https://doi.org/10.1002/aic.17469) |
| `JOBACK` | [`jb.ig_enthalpy_formation`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.ig_formation_formation) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |

### 7.2 Gibbs energy of formation, $\Delta g_f^0$ (J/mol)

The Gibbs energy of the reaction that forms the ideal gas from its elements at 298.15 K. Two group-contribution estimates are tried in this order: Abdulelah-Gani and Joback. Both results are converted from kJ/mol to J/mol. They are independent of $\Delta h_f^0$: the difference between the two properties is not forced to equal $T\Delta s_f^0$.

#### Abdulelah-Gani

The three-level group sum of section 4.1, plus a constant ([Alshehri, 2022](https://doi.org/10.1002/aic.17469)).

**Applicability:** the first-order groups cover the whole molecule.

```python
# ABDULELAH_GANI
ag.ig_formation_gibbs
```

**Inputs:** none from the table (molecular structure only).

#### Joback

A linear group sum ([Joback, 1987](https://doi.org/10.1080/00986448708960487)).

**Applicability:** the Joback groups cover the whole molecule.

```python
# JOBACK
jb.ig_gibbs_formation
```

**Inputs:** none from the table (molecular structure only).

#### Temperature range

One value per compound, in the standard state: the row always has T [K] = 298.15 (`STANDARD_STATE`), whatever T the other rows have.

#### Method labels for $\Delta g_f^0$

| Label | Function | Source |
|---|---|---|
| `ABDULELAH_GANI` | [`ag.ig_formation_gibbs`](https://ipqa-research.github.io/ugropy/core/frag_classes/abdulelah_gani/abdulelah_gani_result.html#ugropy.core.frag_classes.abdulelah_gani.abdulelah_gani_result.AGaniFragmentationResult.ig_formation_gibbs) | [Alshehri, 2022](https://doi.org/10.1002/aic.17469) |
| `JOBACK` | [`jb.ig_gibbs_formation`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.ig_gibbs_formation) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |

### 7.3 Ideal-gas heat capacity, $C_p^{ig}$ (J/(mol K))

The heat capacity at constant pressure of the gas without interactions between its molecules. Four estimates are tried in this order: the monatomic gas, the rigid rotor, Joback and Lastovka-Shaw.

#### Monatomic gas

A gas of single atoms has only the three translational degrees of freedom, so exactly, at any $T$:

```math
C_p^{ig} = \tfrac{5}{2} R
```

Lastovka-Shaw has no monatomic case and gives far more (argon +64%, xenon +419%); through $C_v = C_p^{ig} - R$ the error reached $k_g$ (Chung, xenon +310%). With the exact value, argon and xenon are within 0.5% for $C_p^{ig}$ and $k_g$.

**Applicability:** one neutral atom without hydrogens ([`monatomic`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L124)), such as Ar, Xe and Hg.

```python
# MONATOMIC
2.5 * R_GAS
```

**Inputs:** none from the table (molecular formula only).

#### Rigid rotor

A diatomic molecule adds two rotational degrees of freedom; the vibration is left out:

```math
C_p^{ig} = \tfrac{7}{2} R
```

It is not exact: the vibration adds up to $R$ more, depending on $T$ and on the vibrational frequency, which `molprops` does not have. Within 3% at 298.15 K for H2, N2, O2, CO, NO, HCl and HF, -7% for F2; at 1000 K 4-21% low.

**Applicability:** two atoms, hydrogens included, without net charge ([`diatomic`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L134)), such as H2, N2, O2, CO, NO, HCl and F2. Cl2, Br2 and I2 are excluded and go to Joback: heavy, their vibration is already active at room $T$, and 7/2 R would be 14-21% low at 298.15 K, against Cl2 -4%, Br2 -5%, I2 +9% for Joback.

```python
# RIGID_ROTOR
3.5 * R_GAS
```

**Inputs:** none from the table (molecular formula only).

#### Joback

A cubic in $T$ whose four coefficients are group sums ([Joback, 1987](https://doi.org/10.1080/00986448708960487)).

**Applicability:** Joback has all four coefficients. `ugropy` omits them when the molecule has the ring `-N=` group, which has no heat-capacity values (pyridine and other aromatic nitrogen rings).

```python
# JOBACK
jb.heat_capacity_ideal_gas(T)
```

**Inputs:** none from the table (molecular structure only).

#### Lastovka-Shaw

A correlation in the similarity variable $\alpha_s$, the number of atoms per gram ([Lastovka, 2013](https://doi.org/10.1016/j.fluid.2013.07.023)): a baseline term plus two Einstein-type vibrational terms whose amplitude and characteristic temperature grow with $\alpha_s$. The baseline differs for molecules with a non-aromatic ring ([`cyclic_aliphatic`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L117)); the result, per gram, is multiplied by $M$.

**Applicability:** always, as it needs only the formula. It was developed for hydrocarbons: for oxygenated molecules it can be far from Joback (Cyrene, 30% lower).

```python
# LASTOVKA_SHAW
chemicals.heat_capacity.Lastovka_Shaw(T, similarity_variable, cyclic_aliphatic, MW=MW)
```

**Inputs:** none from the table (molecular formula only).

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | value |
| From $T_{nb}$ to $T_c$ | value |
| From $T_c$ up | value |

#### Method labels for $C_p^{ig}$

| Label | Function | Source |
|---|---|---|
| `MONATOMIC` | [`Estimate._calc_Cp_ig`](https://github.com/alandella/molprops/blob/main/src/molprops/estimate.py#L518) | - |
| `RIGID_ROTOR` | [`Estimate._calc_Cp_ig`](https://github.com/alandella/molprops/blob/main/src/molprops/estimate.py#L518) | - |
| `JOBACK` | [`jb.heat_capacity_ideal_gas`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.heat_capacity_ideal_gas) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |
| `LASTOVKA_SHAW` | [`Lastovka_Shaw`](https://chemicals.readthedocs.io/chemicals.heat_capacity.html#chemicals.heat_capacity.Lastovka_Shaw) | [Lastovka, 2013](https://doi.org/10.1016/j.fluid.2013.07.023) |

### 7.4 Liquid heat capacity, $C_p^{l}$ (J/(mol K))

The heat capacity at constant pressure of the liquid at 1 atm. Two estimates are tried in this order: Rowlinson-Poling and Dadgostar-Shaw.

#### Rowlinson-Poling

A corresponding-states correction from the ideal gas to the liquid, $C_p^{l} - C_p^{ig}$ as a function of $T_r$ and $\omega$ ([Poling, 2001](https://doi.org/10.1036/0070116822)).

$C_p^{ig}$ is the `molprops` estimate at the same $T$, and its label leads the label of the row, e.g. `JOBACK+ROWLINSON_POLING`. On 31 alcohols, glycols, acids and amines at 298.15 K it has a median error of 8.6% (with the databank $T_c$ and $\omega$).

**Applicability:** $C_p^{ig}$ has an estimate at $T$, and the result is positive. It overestimates the smallest alcohols and acids (methanol +57%).

```python
# <Cp_ig>+ROWLINSON_POLING
chemicals.heat_capacity.Rowlinson_Poling(T, Tc, omega, Cp_ig(T))
```

**Inputs:** $T_c$, $\omega$; $C_p^{ig}$ estimated at $T$.

#### Dadgostar-Shaw

A quadratic in $T$ whose coefficients depend on the similarity variable alone ([Dadgostar, 2012](https://doi.org/10.1016/j.fluid.2011.09.015)); the result, per gram, is multiplied by $M$.

On the same 31 polar liquids its median error is 18.5%, always low.

**Applicability:** always, as it needs only the formula. It was developed for hydrocarbons and petroleum fractions.

```python
# DADGOSTAR_SHAW
chemicals.heat_capacity.Dadgostar_Shaw(T, similarity_variable, MW=MW)
```

**Inputs:** none from the table (molecular formula only).

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | value |
| From $T_{nb}$ to $T_c$ | no value |
| From $T_c$ up | no value |

#### Method labels for $C_p^{l}$

| Label | Function | Source |
|---|---|---|
| `<Cp_ig>+ROWLINSON_POLING` | [`Rowlinson_Poling`](https://chemicals.readthedocs.io/chemicals.heat_capacity.html#chemicals.heat_capacity.Rowlinson_Poling) | [Poling, 2001](https://doi.org/10.1036/0070116822) |
| `DADGOSTAR_SHAW` | [`Dadgostar_Shaw`](https://chemicals.readthedocs.io/chemicals.heat_capacity.html#chemicals.heat_capacity.Dadgostar_Shaw) | [Dadgostar, 2012](https://doi.org/10.1016/j.fluid.2011.09.015) |

### 7.5 Real-gas heat capacity, $C_p^{g}$ (J/(mol K))

The heat capacity at constant pressure of the vapour at 1 atm. Two estimates are tried in this order: Peng-Robinson and the ideal gas. The label starts with the method of $C_p^{ig}$.

#### Peng-Robinson

$C_p^{ig}$ plus the departure function of the Peng-Robinson vapour root ([Peng, 1976](https://doi.org/10.1021/i160057a011)) at $(T, P)$:

```math
C_p^{g}(T, P) = C_p^{ig}(T) + C_p^{dep}(T, P)
```

At 1 atm the departure is small, and largest just above $T_{nb}$.

**Applicability:** $C_p^{ig}$ has an estimate at $T$, and the equation has a vapour root at $T$ and $P$, below $T_c$.

```python
# <Cp_ig>+PENG_ROBINSON
Cp_ig(T) + thermo.eos.PR(Tc=Tc, Pc=Pc, omega=omega, T=T, P=P).Cp_dep_g
```

**Inputs:** $T_c$, $P_c$, $\omega$; $C_p^{ig}$ estimated at $T$.

#### Ideal gas

The heat capacity without the residual:

```math
C_p^{g}(T, P) = C_p^{ig}(T)
```

**Applicability:** $C_p^{ig}$ has an estimate at $T$; it is reached when Peng-Robinson has no vapour root, and at and above $T_c$.

```python
# <Cp_ig>+IDEAL_GAS
Cp_ig(T)
```

**Inputs:** $C_p^{ig}$ estimated at $T$.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | no value |
| From $T_{nb}$ to $T_c$ | value |
| From $T_c$ up | value (`<Cp_ig>+IDEAL_GAS`) |

#### Method labels for $C_p^{g}$

| Label | Function | Source |
|---|---|---|
| `<Cp_ig>+PENG_ROBINSON` | [`PR(...).Cp_dep_g`](https://thermo.readthedocs.io/thermo.eos.html#thermo.eos.PR) | [Peng, 1976](https://doi.org/10.1021/i160057a011) |
| `<Cp_ig>+IDEAL_GAS` | [`Estimate._calc_Cp_g`](https://github.com/alandella/molprops/blob/main/src/molprops/estimate.py#L569) | - |

---

## 8. Transport properties

The liquid properties are those of the liquid at 1 atm, and the gas properties those of the gas at low pressure. The gas thermal conductivity is built on the gas dynamic viscosity. The names in the Python calls are defined in [section 3](#3-evaluation-procedure), under "Set-up of the Python calls".

### 8.1 Liquid dynamic viscosity, $\mu_l$ (Pa s)

The resistance of the liquid to flow. Three estimates are used: Joback, else Przedziecki-Sridhar, at low temperature, and Letsou-Stiel, which is valid only at high reduced temperature. Below $T_r$ = 0.70 the low-temperature method is used alone, above 0.76 Letsou-Stiel alone; in between the two are blended in logarithm (`MU_L_BLEND` in [`constants.py`](https://github.com/alandella/molprops/blob/main/src/molprops/constants.py)), so that the curve has no step:

```math
\ln \mu_l = (1 - w) \ln \mu_{low} + w \ln \mu_{LS},
\qquad
w = 3 x^2 - 2 x^3,
\qquad
x = \frac{T_r - 0.70}{0.06} \text{ clipped to } [0, 1]
```

Within the window both values are needed, and the label joins them (`<low>+LETSOU_STIEL`); if either is missing there, $\mu_l$ has no value.

#### Joback

An Andrade-type equation, $\ln(\mu/M)$ linear in $1/T$, whose two parameters are group sums ([Joback, 1987](https://doi.org/10.1080/00986448708960487)).

The exponential form describes the liquid well below the boiling point; the two parameters are fitted group values, so the method is only as good as the groups that make up the molecule.

**Applicability:** Joback has dynamic viscosity values for the groups of the molecule (`jb.sum_na` is not `None`), and $T_r$ is below 0.76.

```python
# JOBACK
jb.viscosity_liquid(T)
```

**Inputs:** none from the table (molecular structure only).

#### Przedziecki-Sridhar

A free-volume model ([Przedziecki, 1985](https://doi.org/10.1002/aic.690310225)): the dynamic viscosity grows as the molar volume $V$ approaches $V_0$, the volume at which the liquid would stop flowing, estimated from the melting point. Volumes in cm3/mol, $P_c$ in bar, the result in cP:

```math
\mu_{low} = \frac{V_0}{E\left(V - V_0\right)}
```

```math
E = -1.12 + \frac{v_c}{12.94 + 0.10 M - 0.23 P_c + 0.0424 T_m - 11.58 T_m/T_c}
```

```math
V_0 = 0.0085\, \omega T_c - 2.02 + \frac{V_m}{0.342\, T_m/T_c + 0.894}
```

`molprops` re-implements this method ([`equations.Przedziecki_Sridhar`](https://github.com/alandella/molprops/blob/main/src/molprops/equations.py#L143), in SI units) because the `chemicals` version takes a single molar volume and computes the other from its own correlation. Here $V = v_{ls}(T)$ and $V_m = v_{ls}(T_m)$, both from the saturated liquid volume estimate of section 6.1. Against the databank it is within about 10% for non-associating liquids, but 55-87% low for alcohols.

**Applicability:** Joback has no dynamic viscosity values for the groups, $T_m$ has a value below $T_c$, and $T_r$ is below 0.76. The result is undefined where $V \le V_0$ (water).

```python
# PRZEDZIECKI_SRIDHAR
equations.Przedziecki_Sridhar(Tm, Tc, Pc, Vc, omega, MW, v_ls(T), v_ls(Tm))
```

**Inputs:** $T_c$, $P_c$, $v_c$, $\omega$, $T_m$; $v_{ls}$ estimated at $T$ and at $T_m$.

#### Letsou-Stiel

A corresponding-states correlation in $\omega$ for the liquid near its critical point ([Letsou, 1973](https://doi.org/10.1002/aic.690190241)).

At 1 atm the liquid exists only below $T_{nb}$, which for most compounds is near $T_r$ = 0.6-0.7: the window and Letsou-Stiel are reached mainly by light gases and by rows with $T$ set close to $T_{nb}$.

**Applicability:** the correlation is valid for $0.76 < T_r < 0.98$. Below 0.76 it is used only in the blend: without a low-temperature method there is no value there.

```python
# LETSOU_STIEL
chemicals.viscosity.Letsou_Stiel(T, MW, Tc, Pc, omega)
```

**Inputs:** $T_c$, $P_c$, $\omega$.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | value |
| From $T_{nb}$ to $T_c$ | no value |
| From $T_c$ up | no value |

#### Method labels for $\mu_l$

| Label | Function | Source |
|---|---|---|
| `JOBACK` | [`jb.viscosity_liquid`](https://ipqa-research.github.io/ugropy/core/frag_classes/joback_model/joback_result.html#ugropy.core.frag_classes.joback.joback_result.JobackFragmentationResult.viscosity_liquid) | [Joback, 1987](https://doi.org/10.1080/00986448708960487) |
| `PRZEDZIECKI_SRIDHAR` | [`Przedziecki_Sridhar`](https://github.com/alandella/molprops/blob/main/src/molprops/equations.py#L143) | [Przedziecki, 1985](https://doi.org/10.1002/aic.690310225) |
| `<low>+LETSOU_STIEL` | [`Estimate._calc_mu_l`](https://github.com/alandella/molprops/blob/main/src/molprops/estimate.py#L599) | - |
| `<low>+LETSOU_STIEL` | [`Letsou_Stiel`](https://chemicals.readthedocs.io/chemicals.viscosity.html#chemicals.viscosity.Letsou_Stiel) | [Letsou, 1973](https://doi.org/10.1002/aic.690190241) |
| `LETSOU_STIEL` | [`Letsou_Stiel`](https://chemicals.readthedocs.io/chemicals.viscosity.html#chemicals.viscosity.Letsou_Stiel) | [Letsou, 1973](https://doi.org/10.1002/aic.690190241) |

### 8.2 Gas dynamic viscosity, $\mu_g$ (Pa s)

The resistance of the gas to flow, at low pressure. Two estimates are tried in this order: Lucas and Yoon-Thodos.

#### Lucas

The Lucas corresponding-states method for gases at low pressure ([Poling, 2001](https://doi.org/10.1036/0070116822)), with a polar correction set by the reduced dipole moment and $Z_c$.

The dipole moment is the databank's, `chemicals.dipole.dipole_moment(CAS)`, when the molecule has a CAS number; without it, `dipole = 0`, the polar correction is off, and the `EstimateWarning` says so. No CAS number is passed, so the quantum correction for He, H2 and D2 is not applied.

**Applicability:** $Z_c$ is not above 0.292. Above it (ethylene glycol) the polar correction is not real and `Lucas_gas` returns a complex number: the next method is used, with a note.

```python
# LUCAS
chemicals.viscosity.Lucas_gas(T, Tc, Pc, Zc, MW, dipole)
```

**Inputs:** $T_c$, $P_c$, $Z_c$; $\mu_D$ from the databank.

#### Yoon-Thodos

A corresponding-states formula for nonpolar gases at low pressure ([Yoon, 1970](https://doi.org/10.1002/aic.690160225)): a function of $T_r$, scaled by $T_c$, $P_c$ and $M$.

**Applicability:** it was developed for nonpolar gases. H2 and He are excluded, as they need other coefficients. It is the value of the table only where Lucas has none, and the `EstimateWarning` then says that it has no polar correction.

```python
# YOON_THODOS
chemicals.viscosity.Yoon_Thodos(T, Tc, Pc, MW)
```

**Inputs:** $T_c$, $P_c$.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | no value |
| From $T_{nb}$ to $T_c$ | value |
| From $T_c$ up | value |

#### Method labels for $\mu_g$

| Label | Function | Source |
|---|---|---|
| `LUCAS` | [`Lucas_gas`](https://chemicals.readthedocs.io/chemicals.viscosity.html#chemicals.viscosity.Lucas_gas) | [Poling, 2001](https://doi.org/10.1036/0070116822) |
| `LUCAS` | [`dipole_moment`](https://chemicals.readthedocs.io/chemicals.dipole.html#chemicals.dipole.dipole_moment) | - |
| `YOON_THODOS` | [`Yoon_Thodos`](https://chemicals.readthedocs.io/chemicals.viscosity.html#chemicals.viscosity.Yoon_Thodos) | [Yoon, 1970](https://doi.org/10.1002/aic.690160225) |

### 8.3 Liquid thermal conductivity, $k_l$ (W/(m K))

The ability of the liquid to conduct heat. Two estimates are tried in this order: Sato-Riedel and Gharagheizi.

#### Sato-Riedel

A corresponding-states correlation in $T_r$, scaled by the molar mass and anchored at the normal boiling point ([Poling, 2001](https://doi.org/10.1036/0070116822)).

It is simple and robust, and needs only $M$, $T_{nb}$ and $T_c$.

**Applicability:** $T_{nb}$ is below $T_c$: otherwise $(1 - T_{br})^{2/3}$ would be zero or complex, and there is no value, with a note. Such data already give a `DataWarning`. It is least reliable for associating liquids, such as water and the small alcohols, as it has no term for polarity or hydrogen bonding.

```python
# SATO_RIEDEL
chemicals.thermal_conductivity.Sato_Riedel(T, MW, Tb, Tc)
```

**Inputs:** $T_{nb}$, $T_c$.

#### Gharagheizi

A correlation in $T$, $M$, $T_{nb}$, $P_c$ and $\omega$, fitted to 1640 compounds at atmospheric pressure ([Gharagheizi, 2013](https://doi.org/10.1002/aic.13938)). It is given for comparison: Sato-Riedel, which needs fewer inputs, comes first.

**Applicability:** $T_{nb}$ is below $T_c$, as for Sato-Riedel.

```python
# GHARAGHEIZI
chemicals.thermal_conductivity.Gharagheizi_liquid(T, MW, Tb, Pc, omega)
```

**Inputs:** $T_{nb}$, $P_c$, $\omega$.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | value |
| From $T_{nb}$ to $T_c$ | no value |
| From $T_c$ up | no value |

#### Method labels for $k_l$

| Label | Function | Source |
|---|---|---|
| `SATO_RIEDEL` | [`Sato_Riedel`](https://chemicals.readthedocs.io/chemicals.thermal_conductivity.html#chemicals.thermal_conductivity.Sato_Riedel) | [Poling, 2001](https://doi.org/10.1036/0070116822) |
| `GHARAGHEIZI` | [`Gharagheizi_liquid`](https://chemicals.readthedocs.io/chemicals.thermal_conductivity.html#chemicals.thermal_conductivity.Gharagheizi_liquid) | [Gharagheizi, 2013](https://doi.org/10.1002/aic.13938) |

### 8.4 Gas thermal conductivity, $k_g$ (W/(m K))

The ability of the gas to conduct heat, at low pressure. Two estimates are tried in this order: Chung and the modified Eucken relation. Both use $C_v = C_p^{ig} - R$ and $\mu_g$ estimated at the same $T$, and inherit their errors.

#### Chung

The Chung method for gases at low pressure ([Chung, 1988](https://doi.org/10.1021/ie00076a024)) relates the conductivity to the dynamic viscosity through a kinetic-theory factor for the internal degrees of freedom, a function of $C_v$, $\omega$ and $T_r$.

**Applicability:** $C_p^{ig}$ and $\mu_g$ have an estimate at $T$.

```python
# CHUNG
T = 400.0    # K, a gas
chemicals.thermal_conductivity.Chung(T, MW, Tc, omega, Cp_ig(T) - R_GAS, mu_g(T))
```

**Inputs:** None

#### Modified Eucken

The simplest relation of the three quantities ([Poling, 2001](https://doi.org/10.1036/0070116822)): the factor depends on $C_v$ alone. It is given for comparison.

**Applicability:** $C_p^{ig}$ and $\mu_g$ have an estimate at $T$.

```python
# EUCKEN_MODIFIED
T = 400.0    # K, a gas
chemicals.thermal_conductivity.Eucken_modified(MW, Cp_ig(T) - R_GAS, mu_g(T))
```

**Inputs:** $C_p^{ig}$ and $\mu_g$ estimated at $T$.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | no value |
| From $T_{nb}$ to $T_c$ | value |
| From $T_c$ up | value |

#### Method labels for $k_g$

| Label | Function | Source |
|---|---|---|
| `CHUNG` | [`Chung`](https://chemicals.readthedocs.io/chemicals.thermal_conductivity.html#chemicals.thermal_conductivity.Chung) | [Chung, 1988](https://doi.org/10.1021/ie00076a024) |
| `EUCKEN_MODIFIED` | [`Eucken_modified`](https://chemicals.readthedocs.io/chemicals.thermal_conductivity.html#chemicals.thermal_conductivity.Eucken_modified) | [Poling, 2001](https://doi.org/10.1036/0070116822) |

### 8.5 Surface tension, $\sigma$ (N/m)

The force per unit of length at the surface between the liquid and its vapour. It has one estimate, Sastri-Rao.

#### Sastri-Rao

A corresponding-states correlation with constants for three chemical classes ([Sastri, 1995](https://doi.org/10.1016/0923-0467(94)02946-6)): a power law in $P_c$, $T_{nb}$ and $T_c$ times $\left[(1 - T_r)/(1 - T_{br})\right]^{m}$, with a different set of constants for alcohols, acids and other compounds.

`chemicaltype` is [`molecule.chemical_type`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L142): `"acid"` for a carboxylic acid group, else `"alcohol"` for an OH on an sp3 carbon (phenols excluded), else `None`. The class constants matter: alcohols and acids follow a different temperature dependence from other organic liquids. `molecule.functional_groups` lists every family of the molecule, e.g. `['ether', 'ketone', 'organic']` for Cyrene, by the patterns of [`thermo`](https://thermo.readthedocs.io/thermo.functional_groups.html), with stricter ones for alcohols, esters and ethers: it only describes the molecule, and no estimate uses it.

**Applicability:** $T_{nb}$ is below $T_c$, as for $k_l$: otherwise there is no value, with a note.

```python
# SASTRI_RAO
chemicals.interface.Sastri_Rao(T, Tb, Tc, Pc, chemicaltype)
```

**Inputs:** $T_{nb}$, $T_c$, $P_c$.

#### Temperature range

| T of the row | Estimate |
|---|---|
| Below $T_{nb}$ | value |
| From $T_{nb}$ to $T_c$ | no value |
| From $T_c$ up | no value |

#### Method labels for $\sigma$

| Label | Function | Source |
|---|---|---|
| `SASTRI_RAO` | [`Sastri_Rao`](https://chemicals.readthedocs.io/chemicals.interface.html#chemicals.interface.Sastri_Rao) | [Sastri, 1995](https://doi.org/10.1016/0923-0467(94)02946-6) |

---

## 9. Summary of the methods

The Est Method column names the method that gave the estimate. This table collects the "Method labels" tables of chapters 4 to 8. The last column applies only to point properties; scalar properties have no temperature dependence.

| Key | Labels, in order of preference | From $T_c$ up |
|---|---|---|
| `T_c` | `JOBACK_TNB`, `ABDULELAH_GANI`, `JOBACK` | |
| `P_c`, `v_c` | `ABDULELAH_GANI`, `JOBACK` | |
| `Z_c` | `DEFINITION` | |
| `omega` | `LEE_KESLER`, `ABDULELAH_GANI`, `JOBACK` | |
| `T_nb` | `JOBACK`, `AMBROSE_WALTON` | |
| `T_m` | `JOBACK` | |
| `P_sat` | `RIEDEL_PLANK_MILLER`, `AMBROSE_WALTON` | no value |
| `Dh_ev` | `VETERE+WATSON`, `CHEN+WATSON`, `RIEDEL+WATSON`, `JOBACK+WATSON` | no value |
| `phi_sat` | `PENG_ROBINSON` | no value |
| `phi_l` | `PENG_ROBINSON` | no value |
| `phi_v` | `PENG_ROBINSON` | as below $T_c$ |
| `v_ls` | `RACKETT`, `YAMADA_GUNN`, `COSTALD` | no value |
| `v_l` | `COSTALD` | no value |
| `v_v` | `PENG_ROBINSON`, `PERFECT_GAS` | second label |
| `v_vs` | `PENG_ROBINSON`, `PERFECT_GAS` | no value |
| `rho_ls`, `rho_vs` | `INVERSE_V` | no value |
| `rho_l` | `INVERSE_V` | no value |
| `rho_v` | `INVERSE_V` | $RT/P$ inverted |
| `Dh0_f`, `Dg0_f` | `ABDULELAH_GANI`, `JOBACK` | |
| `Cp_ig` | `MONATOMIC`, `RIGID_ROTOR`, `JOBACK`, `LASTOVKA_SHAW` | as below $T_c$ |
| `Cp_l` | `<Cp_ig>+ROWLINSON_POLING`, `DADGOSTAR_SHAW` | no value |
| `Cp_g` | `<Cp_ig>+PENG_ROBINSON`, `<Cp_ig>+IDEAL_GAS` | second label |
| `mu_l` | `JOBACK`, `PRZEDZIECKI_SRIDHAR`, `<low>+LETSOU_STIEL`, `LETSOU_STIEL` | no value |
| `mu_g` | `LUCAS`, `YOON_THODOS` | as below $T_c$ |
| `k_l` | `SATO_RIEDEL`, `GHARAGHEIZI` | no value |
| `k_g` | `CHUNG`, `EUCKEN_MODIFIED` | as below $T_c$ |
| `sigma` | `SASTRI_RAO` | no value |

The table is at 1 atm, so `v_l`, `rho_l`, `Cp_l`, `mu_l`, `k_l` and `sigma` have no value from $T_{nb}$ up either, and `v_v`, `rho_v`, `Cp_g`, `mu_g` and `k_g` have none below $T_{nb}$.

`<Cp_ig>` is the label of the ideal-gas heat capacity used, `MONATOMIC`, `RIGID_ROTOR`, `JOBACK` or `LASTOVKA_SHAW`; `<low>` is the low-temperature method of $\mu_l$, `JOBACK` or `PRZEDZIECKI_SRIDHAR`. A property with no value shows `***` in the printed table.

---

## 10. References

- Alshehri, A. S.; Tula, A. K.; You, F.; Gani, R. (2022). Next generation pure component property estimation models: With and without machine learning techniques. *AIChE Journal*, 68(6), e17469. https://doi.org/10.1002/aic.17469
- Ambrose, D.; Walton, J. (1989). Vapour pressures up to their critical temperatures of normal alkanes and 1-alkanols. *Pure and Applied Chemistry*, 61(8), 1395-1403. https://doi.org/10.1351/pac198961081395
- Chung, T. H.; Ajlan, M.; Lee, L. L.; Starling, K. E. (1988). Generalized multiparameter correlation for nonpolar and polar fluid transport properties. *Industrial & Engineering Chemistry Research*, 27(4), 671-679. https://doi.org/10.1021/ie00076a024
- Dadgostar, N.; Shaw, J. M. (2012). A predictive correlation for the constant-pressure specific heat capacity of pure and ill-defined liquid hydrocarbons. *Fluid Phase Equilibria*, 313, 211-226. https://doi.org/10.1016/j.fluid.2011.09.015
- Gharagheizi, F.; Ilani-Kashkouli, P.; Sattari, M.; Mohammadi, A. H.; Ramjugernath, D.; Richon, D. (2013). Development of a general model for determination of thermal conductivity of liquid chemical compounds at atmospheric pressure. *AIChE Journal*, 59(5), 1702-1708. https://doi.org/10.1002/aic.13938
- Hankinson, R. W.; Thomson, G. H. (1979). A new correlation for saturated densities of liquids and their mixtures. *AIChE Journal*, 25(4), 653-663. https://doi.org/10.1002/aic.690250412
- Joback, K. G.; Reid, R. C. (1987). Estimation of pure-component properties from group-contributions. *Chemical Engineering Communications*, 57(1-6), 233-243. https://doi.org/10.1080/00986448708960487
- Lastovka, V.; Shaw, J. M. (2013). Predictive correlations for ideal gas heat capacities of pure hydrocarbons and petroleum fractions. *Fluid Phase Equilibria*, 356, 338-370. https://doi.org/10.1016/j.fluid.2013.07.023
- Lee, B. I.; Kesler, M. G. (1975). A generalized thermodynamic correlation based on three-parameter corresponding states. *AIChE Journal*, 21(3), 510-527. https://doi.org/10.1002/aic.690210313
- Letsou, A.; Stiel, L. I. (1973). Viscosity of saturated nonpolar liquids at elevated pressures. *AIChE Journal*, 19(2), 409-411. https://doi.org/10.1002/aic.690190241
- Peng, D.-Y.; Robinson, D. B. (1976). A new two-constant equation of state. *Industrial & Engineering Chemistry Fundamentals*, 15(1), 59-64. https://doi.org/10.1021/i160057a011
- Poling, B. E.; Prausnitz, J. M.; O'Connell, J. P. (2001). *The Properties of Gases and Liquids*, 5th ed. McGraw-Hill. https://doi.org/10.1036/0070116822
- Przedziecki, J. W.; Sridhar, T. (1985). Prediction of liquid viscosities. *AIChE Journal*, 31(2), 333-335. https://doi.org/10.1002/aic.690310225
- Rackett, H. G. (1970). Equation of state for saturated liquids. *Journal of Chemical & Engineering Data*, 15(4), 514-517. https://doi.org/10.1021/je60047a012
- Sastri, S. R. S.; Rao, K. K. (1995). A simple method to predict surface tension of organic liquids. *The Chemical Engineering Journal and the Biochemical Engineering Journal*, 59(2), 181-186. https://doi.org/10.1016/0923-0467(94)02946-6
- Thomson, G. H.; Brobst, K. R.; Hankinson, R. W. (1982). An improved correlation for densities of compressed liquids and liquid mixtures. *AIChE Journal*, 28(4), 671-676. https://doi.org/10.1002/aic.690280420
- Vetere, A. (1995). Methods to predict the vaporization enthalpies at the normal boiling temperature of pure compounds revisited. *Fluid Phase Equilibria*, 106(1-2), 1-10. https://doi.org/10.1016/0378-3812(94)02627-D
- Watson, K. M. (1943). Thermodynamics of the liquid state. *Industrial & Engineering Chemistry*, 35(4), 398-406. https://doi.org/10.1021/ie50400a004
- Yamada, T.; Gunn, R. D. (1973). Saturated liquid molar volumes. The Rackett equation. *Journal of Chemical & Engineering Data*, 18(2), 234-236. https://doi.org/10.1021/je60057a006
- Yoon, P.; Thodos, G. (1970). Viscosity of nonpolar gaseous mixtures at normal pressures. *AIChE Journal*, 16(2), 300-304. https://doi.org/10.1002/aic.690160225
