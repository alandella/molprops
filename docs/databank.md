# molprops - Databank and data sources

[`Molecule.add_dbdata`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L309) looks a molecule up in the databank of [`chemicals`](https://github.com/CalebBell/chemicals) and writes what it finds in two columns of the data table: DB Data, the value, and DB Source, the name of the table it comes from. The databank is a set of tables installed with the package, so the lookup works offline. This file explains how a value is found, how the tables are described in `PROPERTIES`, and what each source is.

```python
from molprops import Molecule

ethanol = Molecule("Ethanol")
ethanol.from_smiles("CCO")
ethanol.add_dbdata("all")

print(ethanol.get_data("T_c")["DB Data"])
print(ethanol.get_data("T_c")["DB Source"])
```

**Output:**

```text
514.71
HEOS
```

The numbers and the lists in this file are those of chemicals 1.5.2. The estimates are described in [estimate.md](estimate.md), and the fits of the databank correlations in [fitting.md](fitting.md).

## Contents

1. [Usage](#1-usage)
2. [Retrieval procedure](#2-retrieval-procedure)
3. [Data structures](#3-data-structures)
4. [Property registry](#4-property-registry)
5. [Sources by property](#5-sources-by-property)
6. [Update of the data](#6-update-of-the-data)
7. [Description of the sources](#7-description-of-the-sources)

---

## 1. Usage

```python
from molprops import Molecule

ethanol = Molecule("Ethanol")
ethanol.from_smiles("CCO")

ethanol.add_dbdata("all")              # every property
ethanol.add_dbdata("P_sat")            # one property
ethanol.add_dbdata("sigma", "JASPER")  # one property, one source first
```

- **The Data column is never changed.** Your own values stay where they are, and are preferred to the databank.
- **The temperature is that of the row.** A property that depends on temperature is evaluated at the T [K] of its row: the one you gave with [`add_data`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L241) or [`set_temperature`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L294), else 298.15 K.
- **Choosing a source.** The source you name is tried first, and used if it has a value for the compound at that temperature. Otherwise the default order is kept, and a `DatabankWarning` lists the sources of the property. Names are not case sensitive.
- **A source belongs to one property.** With `"all"` it is refused with an `InputError`.

What you get when there is no value:

| Case | One property | `"all"` |
|---|---|---|
| The molecule is not in the databank | `NoValueError` | `NoValueError` |
| No table for the property | `NoValueError` | the row stays empty |
| No value for the compound at that T | `NoValueError` | the row stays empty |

The databank has no table for `v_vs`, `v_l`, `v_v`, `rho_vs`, `rho_l`, `rho_v` and `Cp_g`: these rows only have estimates.

---

## 2. Retrieval procedure

1. **The compound.** The InChIKey of the structure is searched in the databank, which gives the CAS number, kept in `molecule.cas`. The tables are indexed by it.
2. **The phase.** At 1 atm, a liquid row has no value at and above $T_{nb}$, a vapour row none below it, and a saturation row none at and above $T_c$ ([`check_phase`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L419)). A table that reaches past $T_{nb}$ is not used there. If $T_c$ or $T_{nb}$ is unknown, the databank value is kept.
3. **The sources.** [`find_data`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py#L26) tries the sources of the property in order, and stops at the first one with a value. A $T_c$ below 3 K, lower than that of any substance, does not count: the `IUPAC` table has 0.869 K for phenanthrene, instead of 869 K, so its $T_c$ comes from the next source.
4. **The unit.** [`from_source`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py#L229) converts the value to the unit of the data table.

**Properties with one value** ($T_c$, $P_c$, $v_c$, $Z_c$, $\omega$, $T_{nb}$, $T_m$, $\Delta h_f^0$, $\Delta g_f^0$) are read as they are. Sources of estimates come last, so they are used only if there is nothing else.

**Properties that depend on temperature** come from a table of coefficients, with [`table_value`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py#L95). A source is skipped, and the next one is tried, when:

- the compound is not in its table, or one of its coefficients is missing;
- T is outside the range of the correlation, which is never extrapolated;
- the result is not a finite number above zero.

Some tables hold the value itself and no equation: CRC for `Dh_ev`, `Cp_ig` and `Cp_l`, and GHARAGHEIZI for `Dh_ev`. They are valid only at 298.15 K, and are not used at any other temperature.

#### Example: vapour pressure of ethanol at 400 K

PERRY is the first source of `P_sat`. Its row for ethanol, CAS 64-17-5, is:

```text
C1 = 73.304, C2 = -7122.3, C3 = -7.1424, C4 = 2.8853e-06, C5 = 2.0
Tmin = 159.05 K, Tmax = 514.0 K
```

400 K is within the range, so the equation of the table, DIPPR 101, is evaluated with these coefficients:

```math
P_{sat} = \exp\left(C_1 + \frac{C_2}{T} + C_3 \ln T + C_4\, T^{C_5}\right) = 522543\ \text{Pa}
```

The value goes in DB Data of the `P_sat` row, and PERRY in its DB Source.

---

## 3. Data structures

**The databank tables** belong to `chemicals`, and `molprops` only reads them:

- each is a pandas DataFrame, such as `chemicals.vapor_pressure.Psat_data_Perrys2_8`;
- it has one row per compound, indexed by CAS number;
- its columns are named by `chemicals`: `Tc`, `Tmin`, `Tmax`, `C1`, `Hvap298` and so on.

**The data table** belongs to the molecule, and is what [`print_data`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L442) shows:

- it is a dictionary with one row per property, named by `molprops`: `T_c`, `P_sat` and so on;
- its columns are T [K], Data, DB Data, Est Data, Unit, DB Source and Est Method;
- Data, DB Data and Est Data of a row are all at its T [K].

How it shows what is missing:

- `***` is a missing value, and `NONE` the unit of a dimensionless property; `-` is only a minus sign.
- A row that depends on temperature always shows its T, also without a value. The other rows show `***` there, except `Dh0_f` and `Dg0_f`, which are at 298.15 K.

[`add_dbdata`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L309) links the two: it reads a databank table at the temperature of the row, and writes the result in the data table. The names differ on purpose: `Tc` is a column of a databank table, `T_c` is a row of the data table.

---

## 4. Property registry

`PROPERTIES`, in [`properties.py`](https://github.com/alandella/molprops/blob/main/src/molprops/properties.py), lists every property once, in the order of the data table. It says where the databank values come from. Each entry is a `Property` with three fields:

| Field | Meaning |
|---|---|
| `unit` | unit of the data table |
| `need` | `"scalar"` for one value per compound, `"point"` if it depends on temperature |
| `where` | where the databank values are |

The field `where` has three forms:

- **the name of a function of `chemicals`**, such as `"Tc"`: the function knows its own sources and their order;
- **a list of tables**, each a `Source`, in the order in which they are tried;
- **`None`**: the databank has nothing for this property.

A `Source` describes one table and how to evaluate it:

| Field | Meaning | PERRY for `P_sat` |
|---|---|---|
| `name` | the name in DB Source | `"PERRY"` |
| `table` | the table in `chemicals` | `"vapor_pressure.Psat_data_Perrys2_8"` |
| `equation` | the equation, or `None` for a table of values | `"dippr.EQ101"` |
| `columns` | the coefficients, in the order of the equation | `C1` `C2` `C3` `C4` `C5` |
| `factor` | from the unit of the table to ours | `1.0` |
| `bounds` | the range, for a table without `Tmin` and `Tmax` | not given |

**Equations.** Most are functions of `chemicals`. Where it has none in the form of the table, `molprops` has its own in [`equations.py`](https://github.com/alandella/molprops/blob/main/src/molprops/equations.py).

**Constants that are not in the table.** If an equation needs $T_c$, $P_c$, $v_c$, $\omega$ or $T_m$ and the table has no such column, the databank value of the compound is used, not the one you gave.

**Temperature range.** [`table_range`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py#L148) reads `Tmin` and `Tmax` from the row, and stops at `Tc` if there is no `Tmax`, as for WAGNER_MCGARRY. ZABRANSKY has a range for each compound. The other tables without a range have `bounds`: for example `("0.3*Tc", "Tc")` goes from $0.3\,T_c$ to $T_c$.

**Densities.** `v_ls` and `rho_ls` share the same tables, which are in mol/m3 ([`get_sources`](https://github.com/alandella/molprops/blob/main/src/molprops/properties.py#L414)). The value is converted to kg/m3 for `rho_ls`, and inverted for `v_ls`.

The same list is used to fit the correlations to the estimates, as described in [fitting.md](fitting.md).

---

## 5. Sources by property

The sources are given in the order in which they are tried. For the properties with one value the order is that of `chemicals`, and one table compares the properties of a group; `-` means that there are no more sources. For the properties that depend on temperature the order is that of `PROPERTIES`, and each has its own table, with the equation, the temperature range and the number of compounds. The description of each source, with its reference, is in [section 7](#7-description-of-the-sources). The key of each symbol, such as `P_sat` for $P_{sat}$, is in the first table of [estimate.md](estimate.md).

### 5.1 Critical properties

#### Critical constants and acentric factor, $T_c$, $P_c$, $v_c$, $Z_c$ and $\omega$

One value per compound. A `JOBACK` value of the databank is Joback run on its own estimated $T_{nb}$. When $T_{nb}$ is measured, the `molprops` estimate JOBACK_TNB is the same method with more information, and is preferred to it.

| Order | `T_c`, `P_c` | `v_c` | `Z_c` | `omega` |
|---|---|---|---|---|
| 1 | HEOS | HEOS | HEOS | HEOS |
| 2 | IUPAC | IUPAC | IUPAC | PSRK |
| 3 | MATTHEWS | MATTHEWS | MATTHEWS | PD |
| 4 | CRC | CRC | CRC | YAWS |
| 5 | PSRK | PSRK | PSRK | ACENTRIC_DEFINITION |
| 6 | PD | WEBBOOK | WEBBOOK | - |
| 7 | WEBBOOK | PINAMARTINES | PINAMARTINES | - |
| 8 | PINAMARTINES | YAWS | YAWS | - |
| 9 | YAWS | JOBACK | JOBACK | - |
| 10 | JOBACK | FEDORS | - | - |
| 11 | WILSON_JASPERSON | - | - | - |

### 5.2 Vapour-liquid equilibrium

#### Normal boiling point and melting point, $T_{nb}$ and $T_m$

One value per compound.

| Order | `T_nb` | `T_m` |
|---|---|---|
| 1 | HEOS | OPEN_NTBKM |
| 2 | CRC_ORG | CRC_INORG |
| 3 | CRC_INORG | CRC_ORG |
| 4 | COMMON_CHEMISTRY | COMMON_CHEMISTRY |
| 5 | WEBBOOK | WEBBOOK |
| 6 | YAWS | WIKIDATA |
| 7 | WIKIDATA | JOBACK |
| 8 | JOBACK | - |

#### Vapour pressure, $P_{sat}$

Seven correlations. LANDOLT covers by far the most compounds. A row of WAGNER_POLING without `Tmin` starts from 0.1 `Tmax`.

| Order | Source | Equation | Range | Compounds |
|---|---|---|---|---|
| 1 | PERRY | DIPPR 101 | of the table | 340 |
| 2 | WAGNER_MCGARRY | Wagner | `Tmin` of the table to $T_c$ | 245 |
| 3 | WAGNER_POLING | Wagner 2.5-5 | of the table | 104 |
| 4 | ANTOINE_EXTENDED | TRC extended Antoine | of the table | 97 |
| 5 | VDI_PPDS | Wagner 2.5-5 | $T_m$ to $T_c$ | 275 |
| 6 | ANTOINE_POLING | Antoine, log 10 | of the table | 325 |
| 7 | LANDOLT | Antoine, log e | of the table | 6346 |

#### Enthalpy of evaporation, $\Delta h_{ev}$

Three correlations, then two tables of values at 298.15 K.

| Order | Source | Equation | Range | Compounds |
|---|---|---|---|---|
| 1 | PERRY | DIPPR 106 | of the table | 344 |
| 2 | VDI_PPDS | PPDS12 | 0.1 $T_c$ to $T_c$ | 272 |
| 3 | ALIBAKHSHI | Alibakhshi | 0.3 $T_c$ to $T_c$ - 100 K | 1890 |
| 4 | CRC | single value | 298.15 K | 633 |
| 5 | GHARAGHEIZI | single value | 298.15 K | 2723 |

### 5.3 Volumetric properties

#### Saturated liquid density and volume, $\rho_{ls}$ and $v_{ls}$

Five correlations, used for both properties. The other volumes and densities have no table.

| Order | Source | Equation | Range | Compounds |
|---|---|---|---|---|
| 1 | PERRY | DIPPR 105 | of the table | 344 |
| 2 | VDI_PPDS | VDI PPDS density | 0.3 $T_c$ to $T_c$ | 272 |
| 3 | SNM0 | Mchaweh-Moshfeghian | up to $T_c$ | 73 |
| 4 | COSTALD | COSTALD | up to $T_c$ | 192 |
| 5 | RACKETT | Rackett | up to $T_c$ | 186 |

### 5.4 Thermochemical properties

#### Enthalpy and Gibbs energy of formation, $\Delta h_f^0$ and $\Delta g_f^0$

One value per compound, for the ideal gas at 298.15 K. The only table of $\Delta g_f^0$ has 376 compounds.

| Order | `Dh0_f` | `Dg0_f` |
|---|---|---|
| 1 | ATCT_G | CRC |
| 2 | CRC | - |
| 3 | API_TDB_G | - |
| 4 | WEBBOOK | - |
| 5 | TRC | - |
| 6 | JANAF | - |
| 7 | YAWS | - |
| 8 | JOBACK | - |

#### Ideal-gas heat capacity, $C_p^{ig}$

Two correlations, then a table of values at 298.15 K.

| Order | Source | Equation | Range | Compounds |
|---|---|---|---|---|
| 1 | TRC | TRC | of the table | 1961 |
| 2 | POLING | Poling | of the table | 308 |
| 3 | CRC | single value | 298.15 K | 533 |

#### Liquid heat capacity, $C_p^{l}$

Two correlations, then a table of values at 298.15 K.

| Order | Source | Equation | Range | Compounds |
|---|---|---|---|---|
| 1 | PERRY | DIPPR 100 | of the table | 332 |
| 2 | ZABRANSKY | piecewise splines and quasipolynomials | of each compound | 713 |
| 3 | CRC | single value | 298.15 K | 433 |

### 5.5 Transport properties

#### Liquid dynamic viscosity, $\mu_l$

Five correlations.

| Order | Source | Equation | Range | Compounds |
|---|---|---|---|---|
| 1 | PERRY | DIPPR 101 | of the table | 337 |
| 2 | VDI_PPDS | PPDS9 | from the coefficients, within $T_m$ and $T_c$ | 271 |
| 3 | DUTT_PRASAD | Viswanath-Natarajan 3 | of the table | 100 |
| 4 | VN3 | Viswanath-Natarajan 3 | of the table | 432 |
| 5 | VN2 | Viswanath-Natarajan 2 | of the table | 135 |

#### Gas dynamic viscosity, $\mu_g$

Two correlations. The dipole moment used by the Lucas estimate of `mu_g` is also read from the databank, though it is not a row of the data table: its sources are CCCBDB, MULLER, POLING and PSI4_2022A, in this order.

| Order | Source | Equation | Range | Compounds |
|---|---|---|---|---|
| 1 | PERRY | DIPPR 102 | of the table | 345 |
| 2 | VDI_PPDS | DIPPR 100 | not limited | 274 |

#### Liquid thermal conductivity, $k_l$

Two correlations.

| Order | Source | Equation | Range | Compounds |
|---|---|---|---|---|
| 1 | PERRY | DIPPR 100 | of the table | 340 |
| 2 | VDI_PPDS | DIPPR 100 | up to $T_c$ | 271 |

#### Gas thermal conductivity, $k_g$

Two correlations.

| Order | Source | Equation | Range | Compounds |
|---|---|---|---|---|
| 1 | PERRY | DIPPR 102 | of the table | 345 |
| 2 | VDI_PPDS | DIPPR 100 | not limited | 275 |

#### Surface tension, $\sigma$

Four correlations.

| Order | Source | Equation | Range | Compounds |
|---|---|---|---|---|
| 1 | MULERO | REFPROP | of the table | 115 |
| 2 | SOMAYAJULU2 | Somayajulu | triple point to $T_c$ | 64 |
| 3 | VDI_PPDS | DIPPR 106 | $T_m$ to $T_c$ | 272 |
| 4 | JASPER | Jasper | of the table | 522 |

---

## 6. Update of the data

The rows you asked of the databank follow the table: after `add_dbdata("all")` every row does, after `add_dbdata("P_sat")` only that one. They are looked up again when their T [K] changes, with [`add_data`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L241), [`set_temperature`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L294) or by editing the table:

```python
from molprops import Molecule

ethanol = Molecule("Ethanol")
ethanol.from_smiles("CCO")
ethanol.add_dbdata("all")

ethanol.set_temperature(330.0)           # every row that depends on T
ethanol.data["v_v"]["T [K]"] = 360.0     # one row
```

`set_temperature` leaves out the rows with a value in Data, which stay at the T of the measurement: only `add_data` or a direct edit moves them. A temperature must be above 0 K: `add_data` and `set_temperature` raise `InputError` otherwise, and change nothing. A direct edit of the table is not checked.

- **The same source is kept** if it covers the new T. Otherwise the default order is used, and a `DatabankWarning` says so, for example `No PERRY value for 'P_sat' at 150.00 K: no databank value`.
- **A new $T_{nb}$ or $T_c$** can change which phase exists at the T of a row, so every row that depends on the phase is looked up again.
- **A row emptied because its phase does not exist** gets no warning, and is filled again when the phase returns.
- **The order does not matter.** `add_data` stores all its values first, then looks the rows up.
- **The estimates follow.** The rows already estimated are estimated again with the new values.
- **Values that contradict each other** give a `DataWarning`, once per call. The pairs are $T_m$ at or above $T_c$ or $T_{nb}$, $T_{nb}$ at or above $T_c$, $v_{ls}$ at or above $v_{vs}$, and $v_l$ at or above $v_v$. The values are kept.

A new structure, with [`from_smiles`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L210), starts from an empty table.

---

## 7. Description of the sources

**Measured or critically evaluated data**

- `ATCT_G`: [Active Thermochemical Tables](https://doi.org/10.1088/1742-6596/16/1/078) 1.112, gas
- `CCCBDB`: [NIST Computational Chemistry Comparison and Benchmark Database](https://cccbdb.nist.gov/), 2015; dipole moment
- `CRC`: [CRC Handbook of Chemistry and Physics](https://doi.org/10.1201/b17118), 95th ed.
- `CRC_INORG`: [CRC Handbook](https://doi.org/10.1201/b17118), inorganic compounds
- `CRC_ORG`: [CRC Handbook](https://doi.org/10.1201/b17118), organic compounds
- `IUPAC`: [critically evaluated experimental data](https://doi.org/10.1021/je950378q), organic compounds
- `JANAF`: [JANAF thermochemical tables](https://doi.org/10.18434/T42S31), 1998
- `MATTHEWS`: [critically evaluated data](https://doi.org/10.1021/cr60275a004), inorganic compounds, 1972
- `OPEN_NTBKM`: [Bradley Open Melting Point Dataset](https://doi.org/10.6084/m9.figshare.1031637), 2014; median if there are several points
- `WEBBOOK`: [NIST WebBook](https://doi.org/10.18434/T4D303), mostly experimental and averaged values

**Fitted equations of state**

- `HEOS`: [NIST REFPROP](https://doi.org/10.1021/acs.iecr.2c01427) and other high-precision equations of state

**Correlations, within their temperature range**

- `ALIBAKHSHI`: [Alibakhshi, 2017](https://doi.org/10.1016/j.fluid.2016.10.013), one constant per compound
- `ANTOINE_EXTENDED`, `ANTOINE_POLING`, `WAGNER_POLING`: Poling, [The Properties of Gases and Liquids](https://openlibrary.org/isbn/9780070116825), 5th ed.
- `COSTALD`, `RACKETT`: parameters of [Hankinson and Thomson, 1979](https://doi.org/10.1002/aic.690250412)
- `DUTT_PRASAD`: Dutt and Prasad
- `JASPER`: [Jasper, 1972](https://doi.org/10.1063/1.3253106), as reprinted in Lange's Handbook
- `LANDOLT`: Landolt-Boernstein, vol. 20 [A](https://doi.org/10.1007/b71086), [B](https://doi.org/10.1007/b71424), [C](https://doi.org/10.1007/b88812), Antoine equation
- `MULERO`: [Mulero and Cachadina](https://doi.org/10.1063/1.4768782), REFPROP equation
- `PERRY`: [Perry's Chemical Engineers' Handbook](https://openlibrary.org/isbn/9780071422949), 8th ed.
- `SNM0`: parameters of [Mchaweh et al., 2004](https://doi.org/10.1016/j.fluid.2004.06.054)
- `SOMAYAJULU2`: equation of [Somayajulu, 1988](https://doi.org/10.1007/BF00503154), with the coefficients revised by [Mulero et al., 2013](https://doi.org/10.1016/j.fluid.2012.11.038)
- `VDI_PPDS`: VDI Heat Atlas, 2nd ed., Springer, 2010
- `VN2`, `VN3`: Viswanath and Natarajan, Data Book on the Viscosity of Liquids, 1989
- `WAGNER_MCGARRY`: [McGarry](https://doi.org/10.1021/i200021a023), Wagner equation
- `ZABRANSKY`: Zabransky et al., Heat Capacity of Liquids: Critical Review and Recommended Values, 1996

**Compilations of mixed or unstated origin, possibly with estimates**

- `API_TDB_G`: API Technical Data Book, Albahri, gas
- `COMMON_CHEMISTRY`: [CAS Common Chemistry](https://commonchemistry.cas.org/)
- `GHARAGHEIZI`: Gharagheizi et al., enthalpy of evaporation at 298 K, published with a group-contribution model, 2013
- `MULLER`: [Muller, Mokrushina and Arlt](https://doi.org/10.1021/je2013395), data of a group-contribution scheme, 2012; dipole moment
- `PD`: [Passut and Danner](https://doi.org/10.1021/i260047a026), hydrocarbons, 1973
- `PINAMARTINES`: [Pina-Martinez, Privat and Jaubert](https://doi.org/10.1002/aic.17518), data for 1800 fluids
- `POLING`: Poling, [The Properties of Gases and Liquids](https://openlibrary.org/isbn/9780070116825), 5th ed., appendix
- `PSRK`: [PSRK model](https://doi.org/10.1016/j.fluid.2004.11.002), revision IV, experimental and estimated, 2005
- `TRC`: Thermodynamics Research Center, 1994; may be computed
- `WIKIDATA`: [Wikidata](https://www.wikidata.org/)
- `YAWS`: [Yaws, 2014](https://doi.org/10.1016/B978-0-323-28659-6.00029-X), experimental and predicted; `Dh0_f` mostly estimated

**Estimation methods**

- `ACENTRIC_DEFINITION`: definition of $\omega$, applied to a vapour pressure curve
- `FEDORS`: [Fedors](https://doi.org/10.1002/aic.690250129), group contribution, 1979
- `JOBACK`: [Joback and Reid](https://doi.org/10.1080/00986448708960487), group contribution, 1987
- `PSI4_2022A`: [Psi4](https://doi.org/10.1002/wcms.93), quantum chemistry; dipole moment
- `WILSON_JASPERSON`: Wilson and Jasperson, group contribution, 1996
