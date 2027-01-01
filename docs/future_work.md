# molprops - Future developments

Features to consider after v0.1.0, the first release. Already in v0.1.0, and no longer listed: the functional groups, the groups of a molecule, the method behind a fit, the second methods for `mu_g`, `k_l` and `k_g`, and the correction of the critical temperature of phenanthrene.

| # | Feature | Gives | Size |
|---|---|---|---|
| 1 | [Second virial coefficient](#1-second-virial-coefficient) | A new property, $B(T)$ | Medium |
| 3.1 | [Enthalpy of fusion](#31-enthalpy-of-fusion) | A new property, `Dh_fus` | Medium |
| 3.2 | [Solubility parameter](#32-solubility-parameter) | A new property, `delta` | Medium |
| 3.3 | [Enthalpy of combustion](#33-enthalpy-of-combustion) | A new property, `Dh0_c` | Medium |
| 3.4 | [Wilson-Jasperson](#34-critical-constants-by-wilson-jasperson) | A better `T_c` without Joback groups | Medium |
| 3.5 | [Precedence of the methods](#35-precedence-of-abdulelah-gani-and-joback) | Fewer large errors, changed numbers | Study first |
| - | [Mixtures](mixtures.md) | Properties of mixtures, planned for v0.2.0 | Large |

Also: the [comparison with `thermo`](#2-comparison-with-thermo-for-pure-components) behind section 3, the [integration requirements](#4-integration-requirements), and a [databank error](#5-additional-findings) that `molprops` already works around.

## Contents

1. [Second virial coefficient](#1-second-virial-coefficient)
2. [Comparison with thermo for pure components](#2-comparison-with-thermo-for-pure-components)
3. [Proposed additions](#3-proposed-additions)
4. [Integration requirements](#4-integration-requirements)
5. [Additional findings](#5-additional-findings)

---

## 1. Second virial coefficient

**Objective:** a new property, $B(T)$ in m³/mol: the first correction to the ideal gas, $Z = 1 + BP/(RT)$ at low pressure.

**Method:** the correlation of Tsonopoulos ([1974](https://doi.org/10.1002/aic.690200209); constants by family from [Tsonopoulos and Heidman, 1990](https://doi.org/10.1016/0378-3812(90)85126-U)):

```math
\frac{B P_c}{R T_c} = B^{(0)}(T_r) + \omega B^{(1)}(T_r) + \frac{a}{T_r^6} - \frac{b}{T_r^8}
```

$a$ and $b$ are zero for nonpolar compounds. For the others they depend on the family and, mostly, on the dipole moment.

| Need | From |
|---|---|
| $T_c$, $P_c$, $\omega$ | The data table |
| $B$ | [`BVirial_Tsonopoulos_extended`](https://chemicals.readthedocs.io/chemicals.virial.html#chemicals.virial.BVirial_Tsonopoulos_extended) |
| $a$, $b$ | [`BVirial_Tsonopoulos_extended_ab`](https://thermo.readthedocs.io/thermo.functional_groups.html#thermo.functional_groups.BVirial_Tsonopoulos_extended_ab), which finds the family from the SMILES |
| Dipole moment | [`dipole_moment`](https://chemicals.readthedocs.io/chemicals.dipole.html#chemicals.dipole.dipole_moment), a databank by CAS number, already used for `mu_g` |

**Plan:**

1. The nonpolar form ($a = b = 0$): a new row in [`properties.py`](../src/molprops/properties.py), a `_calc_` method in [`estimate.py`](../src/molprops/estimate.py), its name and units in [`properties.js`](../web/js/properties.js).
2. The polar terms. Without a dipole moment: zero, with a note, as `mu_g` does. The RDKit calls it needs in the browser are already in [`bridge.py`](../web/py/bridge.py).
3. Tests against published values; docs.

**Open points:**

- $B$ is negative at ordinary temperatures, while `positive()` drops such values in most estimates.
- Whether `v_v` should also use it: today it comes from Peng-Robinson.

**Limitations:** `thermo` takes plain ethers for esters (`functional_groups` corrects it). It does no harm here, as the two share the same constants.

---

## 2. Comparison with thermo for pure components

Read-only audit of 2026-12-27, before the features listed as done above: `molprops` 0.1.0 against `thermo` 0.6.1, `chemicals` 1.5.2 and `ugropy` 3.2.6. `thermo` and RDKit are already required by `molprops`, so nothing below needs a new dependency.

### 2.1 Scope of the two packages

| Area | In `molprops` | Missing |
|---|---|---|
| Identifiers | Formula, molar mass, InChI, CAS | Functional groups (done since) |
| Constants | Nine, from `T_c` to `Dg0_f` | Three: see below |
| Groups | Abdulelah-Gani and Joback, by `ugropy` | Four methods: see below |
| Saturation | `P_sat`, `Dh_ev`, `phi_sat` | Sublimation |
| Volumes | Liquid, vapour, densities, `phi_l`, `phi_v` | Virial coefficient, solid volume |
| Heat capacities | `Cp_ig`, `Cp_l`, `Cp_g` | Solid |
| Transport | `mu_l`, `mu_g`, `k_l`, `k_g`, `sigma` | A second method (done since) |
| Derived | `Z_c`, densities, fugacity coefficients | Three: see below |
| Fit results | Coefficients, errors, statistics, notes | Method of the curve (done since) |

- **Identifiers:** `molprops` also has the InChIKey and `chemical_type`.
- **Constants:** it has `T_c`, `P_c`, `v_c`, `Z_c`, `omega`, `T_nb`, `T_m`, `Dh0_f` and `Dg0_f`. Missing: enthalpy of fusion, standard entropy, heat of combustion.
- **Groups:** missing are Wilson-Jasperson, Fedors, Bondi and Diky-Joback. The groups found were not shown to the user (done since).
- **Volumes:** the liquid is saturated or compressed. The second virial coefficient is in [section 1](#1-second-virial-coefficient).
- **Transport:** all but `mu_l` had only one method; `sigma` still has one.
- **Derived:** missing are the solubility parameter, the Prandtl number and the kinematic viscosity (`mu_l` and `mu_g` are dynamic).

**Out of scope of this comparison:** electrolytes, reactions, and mixtures (equations of state, flash, activity models, UNIFAC groups, PPR78), which are planned separately in [mixtures.md](mixtures.md).

### 2.2 Performance of the candidate methods

Median and 90th percentile of the absolute deviation from databank values, in %. Bold: the first method of `molprops` today.

| Property | Compounds | Method | Median | 90th percentile |
|---|---|---|---|---|
| `T_c` | 295 | **Joback with measured `T_nb`** | **1.0** | **4.2** |
|  |  | Wilson-Jasperson | 1.5 | 6.5 |
|  |  | Abdulelah-Gani | 2.0 | 14.7 |
|  |  | Joback | 2.8 | 11.3 |
| `P_c` | 212 | **Abdulelah-Gani** | **4.0** | **21.1** |
|  |  | Joback | 4.1 | 13.6 |
|  |  | Wilson-Jasperson | 4.0 | 15.2 |
| `v_c` | 163 | **Abdulelah-Gani** | **3.4** | **11.2** |
|  |  | Joback | 2.7 | 7.9 |
|  |  | Fedors | 3.0 | 10.1 |
| `mu_g` | 353 to 360 | **Lucas** | **3.3** | **13.5** |
|  |  | Yoon-Thodos | 2.8 | 13.5 |
|  |  | Gharagheizi | 3.8 | 12.9 |
| `k_g` | 290 | **Chung** | **4.7** | **17.6** |
|  |  | Modified Eucken | 5.8 | 16.9 |
|  |  | Gharagheizi | 7.6 | 27.2 |
| `k_l` | 248 | **Sato-Riedel** | **7.0** | **19.6** |
|  |  | Gharagheizi | 5.8 | 15.8 |
|  |  | Nicola | 10.0 | 18.2 |
| `sigma` | 322 | **Sastri-Rao** | **3.6** | **12.1** |
|  |  | Miqueu | 3.8 | 24.0 |
|  |  | Brock-Bird | 4.2 | 28.3 |
| Enthalpy of fusion | 107 | Joback (not in `molprops`) | 25.6 | 62.6 |

Constants: a random part of the IUPAC table; Wilson-Jasperson also uses the measured `T_nb`. Transport: databank inputs, at 298.15 K for liquids and at the larger of 1.1 `T_nb` and 298.15 K for gases. Some of these compounds were surely used to build the methods, so the figures compare them; they are not their accuracy on new molecules.

---

## 3. Proposed additions

They add a row to the table, or change numbers. Each is described by its row, its methods in order of preference (`->` leads to the next one), its accuracy, its limitations and its open points, as far as they are known. A new row needs: `PROPERTIES`, a `_calc_` method, `properties.js` (name, unit, search aliases), docs and tests.

### 3.1 Enthalpy of fusion

- **Row:** `Dh_fus`, in J/mol, a scalar.
- **Methods:** databank ([`Hfus`](https://chemicals.readthedocs.io/chemicals.phase_change.html#chemicals.phase_change.Hfus), source `CRC`) -> Joback -> no value.
- **Accuracy:** weak, with a median deviation of 26%: it needs a warning in the docs.
- **Limitations:** `Hfus` falls back to its own Joback, which must not be shown as DB Data. Joback has no value for some ring groups (Cyrene).
- **Search aliases:** `Hfus`, heat of fusion, melting enthalpy.

### 3.2 Solubility parameter

- **Row:** `delta`, in Pa^0.5, at T.
- **Methods:** definition, $\delta = \sqrt{(\Delta h_{ev} - RT)/v_{ls}}$ ([`solubility_parameter`](https://chemicals.readthedocs.io/chemicals.solubility.html#chemicals.solubility.solubility_parameter)), from the best values of the table -> no value.
- **Accuracy:** with databank inputs, a median deviation of 1.4% from the total Hansen parameter (198 compounds).
- **Limitations:** saturation row, only below `T_c`: add it to `PHASES`. In engineering units, MPa^0.5. Without `T_nb` there is no `Dh_ev`, hence no value.

### 3.3 Enthalpy of combustion

- **Row:** `Dh0_c`, in J/mol, a scalar.
- **Methods:** definition, from the formula and the best `Dh0_f` ([`combustion_data`](https://chemicals.readthedocs.io/chemicals.combustion.html#chemicals.combustion.combustion_data)) -> no value.
- **Limitations:** elements it cannot burn, such as silicon, are counted as ash without an error (octamethylcyclotetrasiloxane): give no value there.
- **Open points:** higher or lower heating value (water as liquid or gas). The fuel is an ideal gas, as `Dh0_f`.

### 3.4 Critical constants by Wilson-Jasperson

- **Row:** none, a new method for `T_c` and `P_c`.
- **Methods for `T_c`:** `JOBACK_TNB` -> [`WILSON_JASPERSON`](https://thermo.readthedocs.io/thermo.group_contribution.wilson_jasperson.html) -> `ABDULELAH_GANI` -> `JOBACK`. For `P_c`, last. It needs a `T_nb` from Data or DB Data; without it, today's order.
- **Accuracy:** in section 2.2. `T_c` changes only for molecules without Joback groups.
- **Limitations:** it returns a value even when groups are missing: its two flags must be read, and the value dropped. Its RDKit calls are not yet tried in the browser.

### 3.5 Precedence of Abdulelah-Gani and Joback

- **Row:** none, another order for `P_c`, `v_c` and `Dg0_f`.
- **Methods:** `JOBACK` -> `ABDULELAH_GANI`.
- **Accuracy:** for `P_c` and `v_c` Joback has fewer large errors (section 2.2). The same holds for `Dg0_f`: benzene is 99 kJ/mol by Abdulelah-Gani and 122 by Joback, against 130 measured.
- **Limitations:** another order changes many results and some documented values.
- **Open points:** a study on a larger set of compounds comes first.

### 3.6 Optional additions

- **Prandtl number and kinematic viscosity:** one line each from existing rows, better as an example in the docs than as new rows.
- **[Fedors](https://thermo.readthedocs.io/thermo.group_contribution.fedors.html) for `v_c`** ([1979](https://doi.org/10.1002/aic.690250129)): no better than Joback; only another line in the +N pop-up.
- **Flash point, flammability limits, `logP`:** databank only, as in [`chemicals.safety`](https://chemicals.readthedocs.io/chemicals.safety.html). No estimate: a wrong flash point is a hazard.

### 3.7 Methods not recommended

- **`thermo`'s own [Joback](https://thermo.readthedocs.io/thermo.group_contribution.joback.html):** same method and same coverage as `ugropy` (298 against 299 of 320 molecules), and it can go on with atoms left out.
- **[Bondi](https://thermo.readthedocs.io/thermo.group_contribution.bondi.html) volume and area:** no groups for 86 of 320 molecules; mostly used for mixtures.
- **Standard entropy from `Dh0_f` and `Dg0_f`:** a small difference of large numbers. By Abdulelah-Gani, one compound in ten was off by more than 64% (42 compounds).

---

## 4. Integration requirements

- **Package and page stay apart:** every method in `src/molprops`; the page only shows it.
- **Tests:** the existing checks are never relaxed. New ones are added for each feature: no groups (argon), no `T_nb`, above `T_c`, a phase that does not exist.
- **Estimates stay pure:** never adjusted to the measured value of the same property.
- **Licences:** `thermo`, `chemicals`, `ugropy`, `fluids` and `pulp` are MIT, `rdkit` and `pandas` BSD: no conflict with the PolyForm Strict licence of `molprops`.
- **Weight:** no new package, on the desktop or in the browser. The first use of `thermo.functional_groups` takes about 0.6 s.
- **Names:** `thermo` writes `Tc`, `Hfus`, `Cpg`; `molprops` keeps `T_c`, `Dh_fus`, `Cp_ig`, with those of `thermo` as search aliases of the page. `delta` is a new public name: settle it before the release that has it.

---

## 5. Additional findings

**A wrong critical temperature in `chemicals`.** Its IUPAC table gives 0.869 K for phenanthrene (CAS 85-01-8), instead of 869 K.

- **In `molprops`:** corrected in v0.1.0. A $T_c$ below 3 K is skipped (`T_C_MIN`), and the next source is used: 873.1 K, from `PSRK`.
- **In `chemicals`:** still wrong in 1.5.2. A correction is proposed in [pull request 115](https://github.com/CalebBell/chemicals/pull/115), open on 1 January 2027, so there is nothing left to report.
- **After a release of `chemicals` with the correction:** the value becomes 869 K, from `IUPAC`, without changes to `molprops`. `T_C_MIN` can stay as a safeguard.

**Other compounds.** Among those with at least three measured sources of $T_c$ or $P_c$, phenanthrene is the only one whose first source is far from the others. For $v_c$, hydrazine and tetrafluorohydrazine differ too (source `PSRK`): these are not corrected.
