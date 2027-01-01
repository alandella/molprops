# molprops - Fitting of the databank correlations

[`molprops/fitting.py`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py) (the `Fit` class, with one fitter per equation in [`molprops/fitters.py`](https://github.com/alandella/molprops/blob/main/src/molprops/fitters.py)) turns the estimated curve of a temperature-dependent property into the coefficients of a databank correlation: the same equation, the same coefficient names and the same units as a row of the `chemicals` table of that source. Constants of the molecule that appear in an equation ($T_c$, $P_c$, and a few others, section 2) are not fitted: they are the best values of the `molprops` data table, and are not returned with the coefficients. A compound without data, such as Cyrene, then gets for example a PERRY vapour-pressure row:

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

The vapour pressure is in Pa. The estimate it was fitted to gives 3990.20 Pa.

The fit only reads the molecule: the data table [`molecule.data`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L172) is never changed.

## Contents

1. [Usage](#1-usage)
2. [Problem statement](#2-problem-statement)
3. [Regression data](#3-regression-data)
4. [Units of the coefficients](#4-units-of-the-coefficients)
5. [Weighted least squares](#5-weighted-least-squares)
6. [Variable projection for separable problems](#6-variable-projection-for-separable-problems)
7. [Correlations by property](#7-correlations-by-property)
8. [Goodness of fit](#8-goodness-of-fit)
9. [Limitations](#9-limitations)
10. [References](#10-references)

---

## 1. Usage

The calls, with their default arguments. `molecule` is any `Molecule` after `add_estimate`, and `T_REF` is 298.15 K:

```python
molecule.fit.get_coefficients(key, source, T_range=None)
molecule.fit.calc(key, source, T=T_REF, T_range=None)
molecule.fit.get_results(key, source, T_range=None)
molecule.fit.print_results(key, source, T_range=None, filename=None)
```

- **`get_coefficients`** returns a dictionary: the fitted coefficients, named as the columns of the source, plus `Tmin`, `Tmax` (K) and `max_dev` (section 8). The columns fixed from the data table (section 2) are not in it.
- **`calc`** returns `(value, source)` at T (K), in the unit of `PROPERTIES`, or `None` outside `Tmin`-`Tmax`: the same form as `molecule.estimate.calc(key, T)`.
- **`get_results`** returns a `FitResults`: coefficients, standard errors, 95% intervals, statistics and convergence (section 8).
- **`print_results`** prints the results as a table and returns nothing. With a `filename` it also writes them to `<name>_00.log`, `<name>_01.log`, ...

The arguments are:

```text
key       a temperature-dependent property of PROPERTIES: "P_sat", "Dh_ev", ...
source    one of its fitted sources, as in the tables of section 7: "PERRY", ...
          (not case sensitive)
T_range   (T_min, T_max) in K, to replace the default range of section 3
```

The fit is built once and cached: [`molecule.fit`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L194) is dropped when the estimate is made again, after the data change ([`add_data`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L241), [`add_dbdata`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L309), [`from_smiles`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L210), direct edits), and by [`add_estimate`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L367), whose Est Data are the pinned table points, and within one fit each `(key, source, T_range)` is fitted only once.

[`calc`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py#L104) adds the fixed columns back by itself. To evaluate the coefficients with the `chemicals` function directly, add them from the data table:

```python
from chemicals.vapor_pressure import Wagner_original
from molprops import Molecule

cyrene = Molecule("Cyrene")
cyrene.from_smiles("C1CC(=O)[C@@H]2OC[C@H]1O2")
cyrene.add_dbdata("all")
cyrene.add_estimate("all")

c = cyrene.fit.get_coefficients("P_sat", "WAGNER_MCGARRY")
T_c = cyrene.get_best("T_c")
P_c = cyrene.get_best("P_c")

print(Wagner_original(400.0, T_c, P_c, c["A"], c["B"], c["C"], c["D"]))
print(cyrene.fit.calc("P_sat", "WAGNER_MCGARRY", 400.0))
```

**Output:**

```text
3989.884591254884
(3989.884591254884, 'WAGNER_MCGARRY')
```

Every refused request raises `FitError`, a `ValueError`; a `Fit` kept after the data changed raises `StaleError`. With the same `cyrene`:

```python
from molprops.errors import FitError

requests = [
	("P_c", "JOBACK"),
	("Dh_ev", "CRC"),
	("Cp_ig", "TRC"),
	("P_sat", "MULERO"),
	("mu_l", "PERRY", (600.0, 700.0)),
]
for request in requests:
	try:
		cyrene.fit.get_coefficients(*request)
	except FitError as error:
		print(error)
```

**Output:**

```text
'P_c' does not depend on temperature: it has no coefficients
CRC has a single value of 'Dh_ev' at 298.15 K, not a correlation
TRC of 'Cp_ig' is not one correlation that can be fitted
No MULERO correlation for 'P_sat'. Known: PERRY, WAGNER_MCGARRY, WAGNER_POLING,
    VDI_PPDS, ANTOINE_POLING, LANDOLT
No estimate of 'mu_l' between 600.00 and 700.00 K: no liquid at 600.00 K,
    at or above T_nb (and 49 more notes)
```

The last two messages are one line each, broken here to fit the page.

Outside the fitted range [`calc`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py#L104) refuses nothing but gives `None`, as [`estimate.calc`](https://github.com/alandella/molprops/blob/main/src/molprops/estimate.py#L96) does where an estimate has no value. With the same `cyrene`:

```python
print(cyrene.fit.calc("P_sat", "PERRY", 200.0))    # the range is 298.15-729.03 K
```

**Output:**

```text
None
```

Only properties whose estimate gives values can be fitted. At present these are `P_sat`, `Dh_ev`, `v_ls`, `rho_ls`, `Cp_ig`, `Cp_l`, `mu_l`, `mu_g`, `k_l`, `k_g` and `sigma`; the fitted range is the part of the requested range where the estimate has values (for Cyrene, `mu_l` only above $0.76\,T_c$, without Joback dynamic viscosity groups; `Cp_l`, `mu_l`, `k_l` and `sigma` only up to $T_{nb}$, and `mu_g` and `k_g` only above it, since the table is at 1 atm); each new `_calc_<key>` in [`estimate.py`](https://github.com/alandella/molprops/blob/main/src/molprops/estimate.py) makes the correlations of that property fittable, with no change to [`fitting.py`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py).

---

## 2. Problem statement

For a property $y(T)$ and a source $s$, `PROPERTIES` gives the correlation $f_s(T;\boldsymbol\theta)$ (a function of `chemicals`, or of [`equations.py`](https://github.com/alandella/molprops/blob/main/src/molprops/equations.py) where `chemicals` has none in the form of the table), the names of its coefficients $\boldsymbol\theta$, and a unit factor. The estimate gives $y^{\text{est}}(T)$, for example Ambrose-Walton ([Ambrose, 1989](https://doi.org/10.1351/pac198961081395)) for $P_{sat}$ or Vetere + Watson ([Vetere, 1995](https://doi.org/10.1016/0378-3812(94)02627-D); [Watson, 1943](https://doi.org/10.1021/ie50400a004)) for $\Delta h_{ev}$. The fit looks for

```math
\hat{\boldsymbol\theta} = \arg\min_{\boldsymbol\theta} \sum_{i=1}^{N} \left( w_i \, \frac{f_s(T_i;\boldsymbol\theta) - y_i}{y_i} \right)^2 ,
\qquad y_i = y^{\text{est}}(T_i),
```

that is, the smallest weighted **relative** deviations from the estimated curve. Relative deviations are the natural measure for properties spanning orders of magnitude ($P_{sat}$ goes from a few Pa to MPa): an absolute criterion would fit only the high-pressure end.

Some coefficients are not fitted but fixed: the constants of the molecule that the equation contains ($T_c$, $P_c$, $v_c$, $\omega$, the molar mass), taken as the best values of the data table ([`molecule.get_best`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L396): Data, else DB Data, else Est Data; Est Data first when it refines the same databank estimate, as JOBACK_TNB does for chemicals' JOBACK). The fitted curve then ends at the same critical point as the rest of the molecule. Being inputs, not results of the fit, they are used internally by [`calc`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py#L104) but not returned by [`get_coefficients`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py#L81):

| Equation | Fixed columns, from the data table |
|---|---|
| Wagner, Wagner 2.5-5 | `Tc`, `Pc` |
| DIPPR 106, PPDS12 | `Tc` |
| DIPPR 105 | `C3` $= T_c$ |
| VDI PPDS density | `Tc`, `MW` |
| COSTALD | `Tc` |
| Rackett | `Tc`, `Pc` |
| SNM0 | `Tc`, `Vc`, `omega` |
| REFPROP, Somayajulu | `Tc` |

Without `T_range`, the default range (section 3) is also cut to the range of validity of the source, when `PROPERTIES` gives it in $T_c$ or $T_m$: $T_m$ to $T_c$ for VDI PPDS $P_{sat}$, $0.1\,T_c$ to $T_c$ for VDI PPDS $\Delta h_{ev}$.

---

## 3. Regression data

**Points of the curve.** $N = 50$ temperatures, evenly spaced in $[T_{min}, T_{max}]$, each with weight $w_i = 1$:

```math
T_{min} = \max(T_m,\ 0.4\,T_c), \qquad T_{max} = 0.98\,T_c ,
```

the liquid range, with the best $T_m$ and $T_c$ of the table ($T_m = 0$ if unknown). The upper end stays below $T_c$, where saturation properties have singular derivatives ($\Delta h_{ev} \propto (1-T_r)^{0.38}$, $\sigma \propto (1-T_r)^{1.26}$) that no smooth correlation follows well. Points where the estimate gives no value, or a non-positive or non-finite one, are dropped.

**Point of the data table.** If the row of the property has an Est Data at its T [K], and that T is inside the `T_range` given (always, with the default range), it is added with weight $w = 10^3$. Since the weights enter squared, it counts as $10^6$ points of the curve: the fitted curve passes through it to within about $10^{-8}$ relative (Cyrene, $P_{sat}$ PERRY, WAGNER_MCGARRY, VDI_PPDS), $10^{-7}$ for the stiffer Antoine forms (LANDOLT, ANTOINE_POLING). With the default range, the range is widened to include it; a `T_range` given is never widened:

```math
T_{min} \leftarrow \min(T_{min}, T_\text{row}), \qquad T_{max} \leftarrow \max(T_{max}, T_\text{row}).
```

That point is on the estimated curve itself, so holding it does not distort the fit; it guarantees that the fitted row and the data table agree exactly at the temperature the user sees.

**Enough points.** At least $p + 2$ points are required, $p$ being the number of columns of the equation, fixed ones included.

---

## 4. Units of the coefficients

The coefficients are returned in the units of the source, so that they can be used directly in the `chemicals` function, just like a databank row. The data table, instead, is in the units of `PROPERTIES`. [`from_source`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py#L229) and [`to_source`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py#L244), in [`databank.py`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py), convert both ways, with the same rules used by [`find_data`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py#L26) for the databank:

```math
y_\text{PROPERTIES} = \text{from\_source}(y_s) = \begin{cases}
y_s \, k \, M/1000 & \rho_{ls}: \text{mol/m}^3 \to \text{kg/m}^3 \\
1/(y_s \, k) & v_{ls}: \text{mol/m}^3 \to \text{m}^3\text{/mol} \\
y_s \, k & \text{otherwise}
\end{cases}
```

with $k$ the factor of `PROPERTIES` (for example $10^{-3}$ for PERRY $C_p^{l}$, J/kmol/K to J/mol/K) and $M$ the molar mass in g/mol. [`to_source`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py#L244) is the inverse. The fit is done on $y_s$; [`calc`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py#L104) converts back.

The Landolt-Boernstein Antoine coefficients are in natural logarithm: [`call_equation`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py#L207) passes `base = e` to `chemicals.vapor_pressure.Antoine`, as for the databank. The Poling Antoine coefficients are in base 10, and use [`equations.Antoine_10`](https://github.com/alandella/molprops/blob/main/src/molprops/equations.py#L36). The density sources whose `chemicals` function returns a molar volume or kg/m3 (VDI PPDS, SNM0, COSTALD, Rackett) go through [`equations.py`](https://github.com/alandella/molprops/blob/main/src/molprops/equations.py) too, which returns mol/m3 as the rule above expects.

---

## 5. Weighted least squares

Nearly all fits reduce to linear least-squares problems, alone or inside a search over a few nonlinear coefficients (section 6); the exceptions are DIPPR 102 (7.7), fitted by nonlinear least squares, and SNM0 (7.3), a one-dimensional search on the full residual. With a design matrix $A \in \mathbb{R}^{N\times p}$, a target $\mathbf b$ and weights $W = \operatorname{diag}(w_i)$:

```math
\hat{\mathbf x} = \arg\min_{\mathbf x} \lVert W (A \mathbf x - \mathbf b) \rVert_2^2 .
```

**Relative weights.** When the target is $\ln y$, residuals are already relative, since $\ln f - \ln y \approx (f - y)/y$. When the target is $y$ itself (polynomials), the weights are divided by $y_i$: $w_i \to w_i / y_i$.

**Column scaling.** The columns can differ by many orders of magnitude ($T^4 \sim 10^{11}$ next to $1$; $T^{-15} \sim 10^{-40}$). Each column of $WA$ is divided by its norm,

```math
D = \operatorname{diag}\left(\lVert (WA)_{:,j} \rVert_2\right), \qquad
\hat{\mathbf z} = \arg\min_{\mathbf z} \lVert W A D^{-1} \mathbf z - W \mathbf b \rVert_2^2, \qquad \hat{\mathbf x} = D^{-1} \hat{\mathbf z},
```

which equalises the columns and keeps the condition number low (Golub, 2013). The scaled problem is solved by `numpy.linalg.lstsq` (SVD, LAPACK `gelsd`), which also returns the minimum-norm solution when columns are nearly dependent (Golub, 2013).

The function [`_lstsq`](https://github.com/alandella/molprops/blob/main/src/molprops/fitters.py#L36) returns $\hat{\mathbf x}$ and the weighted sum of squared residuals $S = \lVert W(A\hat{\mathbf x} - \mathbf b)\rVert^2$, used to compare candidates.

---

## 6. Variable projection for separable problems

Several equations are linear in all coefficients but one to three. Split $\boldsymbol\theta = (\boldsymbol\alpha, \boldsymbol\beta)$, with $\boldsymbol\alpha$ entering linearly:

```math
g\big(f_s(T;\boldsymbol\theta)\big) = A(\boldsymbol\beta)\,\boldsymbol\alpha .
```

For every $\boldsymbol\beta$ the best $\boldsymbol\alpha$ is the linear solution of section 5, so the problem reduces to the few nonlinear coefficients:

```math
\hat{\boldsymbol\beta} = \arg\min_{\boldsymbol\beta} S\big(\boldsymbol\beta\big), \qquad
S(\boldsymbol\beta) = \min_{\boldsymbol\alpha} \lVert W (A(\boldsymbol\beta)\boldsymbol\alpha - \mathbf b) \rVert^2 .
```

This is the variable projection method of Golub and Pereyra ([Golub, 1973](https://doi.org/10.1137/0710036)): it needs no initial values for $\boldsymbol\alpha$, and the reduced problem is smaller and better conditioned than the full one. The outer minimisation uses:

```text
one beta        Brent's bounded method (Brent, 1973),
                scipy.optimize.minimize_scalar(method="bounded"),
                on an interval that keeps the equation defined:
                DIPPR 101 (after a scan of the integers), Antoine, DIPPR 105,
                Viswanath-Natarajan 3
two or three    Nelder-Mead (Nelder, 1965), scipy.optimize.minimize,
                from a small grid of starting points, keeping the best result,
                since the reduced surface can have local minima:
                PPDS9 (two), REFPROP with two or three terms
```

---

## 7. Correlations by property

The properties in the order of `PROPERTIES`. Each section has the same parts: an introduction, the sources in the order in which [`find_data`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py#L26) tries them, the sources that are not fitted, and then the equations, each with its form and its **Regression**. An equation is described once, where it first appears; later uses point back to it. $T_r = T/T_c$ and $\tau = 1 - T_r$, with $T_c$ the best value of the table.

The table of each property lists every source `PROPERTIES` gives for it: the name to pass as `source`, the equation of its `chemicals` table, whether [`get_coefficients`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py#L81) can fit it, and the coefficients it then returns, without the ones fixed from the data table (section 2); `***` marks a source that is read for DB Data but not fitted: [`get_coefficients`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py#L81) refuses it.

Some sources were added from the rankings of `thermo` (all the VDI PPDS tables, WAGNER_POLING, ANTOINE_POLING, ANTOINE_EXTENDED, ALIBAKHSHI, GHARAGHEIZI, SNM0, COSTALD, RACKETT, ZABRANSKY, VN3, VN2, SOMAYAJULU2). Where `chemicals` has no function in the form of the table, `molprops` has one in [`equations.py`](https://github.com/alandella/molprops/blob/main/src/molprops/equations.py).

The equations linear in all their free coefficients but written in a nonlinear form (PPDS12, Somayajulu) share one fitter: the columns of the linear system are the equation itself evaluated with one free coefficient at 1 and the others at 0, minus the equation with all at 0.

### 7.1 Vapour pressure, $P_{sat}$

Seven sources. The logarithm of the pressure is fitted in all the equations.

| Source | Equation | Fitted | Returned |
|---|---|---|---|
| PERRY | DIPPR 101 | yes | `C1` `C2` `C3` `C4` `C5` |
| WAGNER_MCGARRY | Wagner | yes | `A` `B` `C` `D` |
| WAGNER_POLING | Wagner 2.5-5 | yes | `A` `B` `C` `D` |
| ANTOINE_EXTENDED | TRC extended Antoine | no | *** |
| VDI_PPDS | Wagner 2.5-5 | yes | `A` `B` `C` `D` |
| ANTOINE_POLING | Antoine, log 10 | yes | `A` `B` `C` |
| LANDOLT | Antoine, log e | yes | `A` `B` `C` |

**Sources not fitted:** ANTOINE_EXTENDED. Its high-temperature terms were never fitted, so it was only a plain Antoine, already covered by ANTOINE_POLING.

#### DIPPR 101 - PERRY

```math
\ln P_{sat} = C_1 + \frac{C_2}{T} + C_3 \ln T + C_4\, T^{C_5}
```

The same equation is used for $\mu_l$ PERRY (7.6), with $\mu_l$ in place of $P_{sat}$ (Green, 2008).

**Regression:** for a fixed $C_5$, linear in $C_1 \dots C_4$ with target $\ln P_{sat}$ and columns $(1,\ 1/T,\ \ln T,\ T^{C_5})$, so $C_5$ is the only nonlinear coefficient (section 6). It is found in two steps:

1. **Integer scan.** The Perry tables use mostly integer exponents (in the vapour-pressure table: 2 for 155 compounds, 6 for 145, 1 for 38, and one 5.7; in the dynamic viscosity table also 10, -5, -6, -10, -15). $S(C_5)$ is computed for every integer $C_5 \in \{-15,\dots,10\} \setminus \{0\}$ ($C_5 = 0$ is excluded: $T^0 = 1$ repeats the column of $C_1$), and the best integer $E^\ast$ is kept. The scan locates the basin of the global minimum, which a local search alone could miss: $S(C_5)$ is not convex over this range (for Cyrene's vapour pressure it has two local minima, near $-1.0$ and near $5.6$).
2. **Real refinement.** Brent's method (Brent, 1973) on $[E^\ast - 1,\ E^\ast + 1]$, an interval that brackets the minimum found by the scan, gives a real $C_5$. It replaces $E^\ast$ only if it lowers $S$, so the refinement can never make the fit worse. The interval is a window, not a limit: a $C_5$ at its end gives no warning, and a poor fit is caught by `max_dev` instead.

```math
\hat C_5 = \arg\min_{C_5 \in [E^\ast - 1,\ E^\ast + 1]} S(C_5), \qquad E^\ast = \arg\min_{E \in \mathbb{Z},\ -15 \le E \le 10,\ E \ne 0} S(E) .
```

For Cyrene's vapour pressure the scan gives $E^\ast = 6$ and the refinement $\hat C_5 = 5.642$.

#### Wagner - WAGNER_MCGARRY

```math
\ln \frac{P_{sat}}{P_c} = \frac{A\,\tau + B\,\tau^{1.5} + C\,\tau^{3} + D\,\tau^{6}}{T_r}
```

The equation of Wagner, with the exponents of McGarry ([Wagner, 1973](https://doi.org/10.1016/0011-2275(73)90003-9); [McGarry, 1983](https://doi.org/10.1021/i200021a023)).

**Regression:** with $T_c$ and $P_c$ fixed at the best values, multiplying by $T_r$ gives a linear problem, with target $T_r \ln(P_{sat}/P_c)$ and columns $(\tau,\ \tau^{1.5},\ \tau^3,\ \tau^6)$.

#### Wagner 2.5-5 - WAGNER_POLING, VDI_PPDS

```math
\ln \frac{P_{sat}}{P_c} = \frac{A\,\tau + B\,\tau^{1.5} + C\,\tau^{2.5} + D\,\tau^{5}}{T_r}
```

The same form, with other exponents.

**Regression:** as Wagner above, with columns $(\tau,\ \tau^{1.5},\ \tau^{2.5},\ \tau^5)$.

#### Antoine - ANTOINE_POLING, LANDOLT

```math
\log P_{sat} = A - \frac{B}{T + C}
```

The equation of Antoine (Antoine, 1888), in base 10 for ANTOINE_POLING ([`equations.Antoine_10`](https://github.com/alandella/molprops/blob/main/src/molprops/equations.py#L36)), in natural logarithm for LANDOLT, as the Landolt-Boernstein table ([Hall, 1999](https://doi.org/10.1007/b71086); section 4).

**Regression:** for a fixed $C$, linear in $A, B$ with columns $(1,\ -1/(T+C))$; $C$ by Brent's method on $[-0.95\,T_{min},\ 200]$ K, which keeps $T + C > 0$ over the range.

### 7.2 Enthalpy of evaporation, $\Delta h_{ev}$

Five sources, two of them correlations that can be fitted.

| Source | Equation | Fitted | Returned |
|---|---|---|---|
| PERRY | DIPPR 106 | yes | `C1` `C2` `C3` `C4` |
| VDI_PPDS | PPDS12 | yes | `A` `B` `C` `D` `E` |
| ALIBAKHSHI | Alibakhshi | no | *** |
| CRC | single value at 298.15 K | no | *** |
| GHARAGHEIZI | single value at 298.15 K | no | *** |

**Sources not fitted:** ALIBAKHSHI, CRC and GHARAGHEIZI. ALIBAKHSHI has a single free constant $C$ in $\Delta h_{ev} = (4.5\pi N_A)^{1/3}\, 4.2\times10^{-7} (T_c - 6) - \tfrac{R}{2} T \ln T + C T$, and could not follow the estimated curve (11% at worst for Cyrene, even within its range 0.3 $T_c$ to $T_c - 100$ K). CRC and GHARAGHEIZI are single values at 298.15 K.

#### DIPPR 106 - PERRY

```math
\Delta h_{ev} = C_1\, \tau^{\,C_2 + C_3 T_r + C_4 T_r^2}
```

The surface tension VDI_PPDS (7.10) uses the same equation (Green, 2008), with $\sigma$ in place of $\Delta h_{ev}$ and one more term, $E\,T_r^3$, in the exponent, fitted with one more column.

**Regression:** with $T_c$ fixed, the logarithm is linear:

```math
\ln \Delta h_{ev} = \ln C_1 + C_2 \ln\tau + C_3\, T_r \ln\tau + C_4\, T_r^2 \ln\tau .
```

The Watson extrapolation of the estimate, $\Delta h(T) = \Delta h(T_{nb}) \left[(1-T_r)/(1-T_{br})\right]^{0.38}$ ([Watson, 1943](https://doi.org/10.1021/ie50400a004)), is exactly of this form with $C_2 = 0.38$ and $C_3 = C_4 = 0$, so the fit is exact (deviation $\sim 10^{-13}$).

#### PPDS12 - VDI_PPDS

```math
\Delta h_{ev} = R T_c \left(A\tau^{1/3} + B\tau^{2/3} + C\tau + D\tau^2 + E\tau^6\right)
```

A sum of powers of $\tau$, scaled by $R T_c$.

**Regression:** linear, with the shared fitter.

### 7.3 Saturated liquid density and volume, $\rho_{ls}$ and $v_{ls}$

Both properties read the same tables, in mol/m3 (section 4); the fit is done in that unit. Some of the equations give a density and the others a volume, and one is the inverse of the other: $\rho_{ls} = (M/1000)/v_{ls}$, with $M$ in g/mol. Each equation is given below for both, in the units of the data table, kg/m3 and m3/mol.

| Source | Equation | Fitted | Returned |
|---|---|---|---|
| PERRY | DIPPR 105 | yes | `C1` `C2` `C4` |
| VDI_PPDS | VDI PPDS density | yes | `rhoc` `A` `B` `C` `D` |
| SNM0 | Mchaweh-Moshfeghian | yes | `delta_SRK` |
| COSTALD | COSTALD | yes | `Vchar` `omega_SRK` |
| RACKETT | Rackett | yes | `Z_RA` |

**Sources not fitted:** none.

#### DIPPR 105 - PERRY

```math
\rho_{ls} = \frac{M}{1000}\,\frac{C_1}{C_2^{\,1 + (1 - T/C_3)^{C_4}}}, \qquad
v_{ls} = \frac{C_2^{\,1 + (1 - T/C_3)^{C_4}}}{C_1}
```

The DIPPR form (Green, 2008) of the Rackett equation ([Rackett, 1970](https://doi.org/10.1021/je60047a012)), with $C_3$ fixed at $T_c$.

**Regression:** the fit is on the density in mol/m3, $1/v_{ls}$; for a fixed $C_4$, with $u = (1 - T/T_c)^{C_4}$,

```math
\ln \frac{1}{v_{ls}} = (\ln C_1 - \ln C_2) - \ln C_2 \; u ,
```

linear in two unknowns $x_0 = \ln C_1 - \ln C_2$ and $x_1 = -\ln C_2$, hence $\ln C_2 = -x_1$ and $\ln C_1 = x_0 - x_1$. $C_4$ by Brent's method on $[0.05,\ 1.5]$ (the Rackett exponent is $2/7 \approx 0.286$).

#### VDI PPDS density - VDI_PPDS

```math
\rho_{ls} = \rho_c + A\tau^{0.35} + B\tau^{2/3} + C\tau + D\tau^{4/3}, \qquad
v_{ls} = \frac{M/1000}{\rho_{ls}}
```

Here $\rho_c$ and $A \dots D$ are in kg/m3. The density is converted to mol/m3 with the molar mass ([`equations.rho_VDI_PPDS`](https://github.com/alandella/molprops/blob/main/src/molprops/equations.py#L71)).

**Regression:** linear in $\rho_c, A \dots D$, with relative weights.

#### Mchaweh-Moshfeghian - SNM0

```math
v_{ls} = \text{SNM0}(T;\, T_c, v_c, \omega, \delta_{SRK}), \qquad
\rho_{ls} = \frac{M/1000}{v_{ls}}
```

The SRK-based volume of `chemicals.volume.SNM0` with the volume shift $\delta_{SRK}$, the only fitted coefficient.

**Regression:** Brent's method on $\delta_{SRK} \in [-1, 1]$.

#### COSTALD - COSTALD

```math
v_{ls} = V^\ast V_0(T_r)\left[1 - \omega_{SRK} V_\delta(T_r)\right], \qquad
\rho_{ls} = \frac{M/1000}{v_{ls}}
```

A two-term expansion in the acentric factor, scaled by the characteristic volume $V^\ast$.

**Regression:** linear in $V^\ast$ and $V^\ast\omega_{SRK}$, with target $v_{ls}$; $V_0$ and $V_0 V_\delta$ are taken from `chemicals.volume.COSTALD` itself at $V^\ast = 1$.

#### Rackett - RACKETT

```math
v_{ls} = \frac{R T_c}{P_c}\, Z_{RA}^{\,1 + (1 - T_r)^{2/7}}, \qquad
\rho_{ls} = \frac{M/1000}{v_{ls}}
```

The equation of Rackett ([Rackett, 1970](https://doi.org/10.1021/je60047a012)), with one coefficient, $Z_{RA}$.

**Regression:** linear in $\ln Z_{RA}$, with target $\ln v_{ls} - \ln(R T_c/P_c)$.

### 7.4 Ideal-gas heat capacity, $C_p^{ig}$

Three sources, one of them a correlation that can be fitted.

| Source | Equation | Fitted | Returned |
|---|---|---|---|
| TRC | TRC (TRC, 1994) | no | *** |
| POLING | Poling | yes | `a0` `a1` `a2` `a3` `a4` |
| CRC | single value at 298.15 K | no | *** |

**Sources not fitted:** TRC and CRC. TRC (TRC, 1994) has three nonlinear coefficients and a piecewise variable, which needed a multi-start search: fit POLING instead. CRC is a single value at 298.15 K.

#### Poling - POLING

```math
\frac{C_p^{ig}}{R} = a_0 + a_1 T + a_2 T^2 + a_3 T^3 + a_4 T^4
```

A polynomial of fourth degree in $T$ (Poling, 2001).

**Regression:** linear, with target $C_p^{ig}/R$ and relative weights.

### 7.5 Liquid heat capacity, $C_p^{l}$

Three sources, one of them a correlation that can be fitted.

| Source | Equation | Fitted | Returned |
|---|---|---|---|
| PERRY | DIPPR 100 | yes | `A` `B` `C` `D` `E` |
| ZABRANSKY | piecewise splines and quasipolynomials | no | *** |
| CRC | single value at 298.15 K | no | *** |

**Sources not fitted:** ZABRANSKY and CRC. ZABRANSKY is a set of piecewise splines and quasipolynomials, not one correlation; CRC is a single value at 298.15 K.

#### DIPPR 100 - PERRY

```math
C_p^{l} = A + B\,T + C\,T^2 + D\,T^3 + E\,T^4
```

The same polynomial (Green, 2008) is used for $\mu_g$, $k_l$ and $k_g$ (7.7-7.9), with that property in place of $C_p^{l}$; for $k_l$ PERRY the columns are `C1` to `C5` instead of `A` to `E`.

**Regression:** linear, with relative weights. $C_p^{l}$ is fitted in J/kmol/K, the unit of the Perry table.

### 7.6 Liquid dynamic viscosity, $\mu_l$

Five sources, with four different equations.

| Source | Equation | Fitted | Returned |
|---|---|---|---|
| PERRY | DIPPR 101 (7.1) | yes | `C1` `C2` `C3` `C4` `C5` |
| VDI_PPDS | PPDS9 | yes | `A` `B` `C` `D` `E` |
| DUTT_PRASAD | Viswanath-Natarajan, three coefficients | yes | `A` `B` `C` |
| VN3 | Viswanath-Natarajan, three coefficients | yes | `A` `B` `C` |
| VN2 | Viswanath-Natarajan, two coefficients | yes | `A` `B` |

**Sources not fitted:** none.

#### PPDS9 - VDI_PPDS

```math
\mu_l = E \exp\left(A z^{1/3} + B z^{4/3}\right), \qquad z = \frac{C - T}{T - D}
```

An exponential in the reduced variable $z$, which vanishes at $T = C$.

**Regression:** for given $C > T_{max}$ and $D < T_{min}$, linear in $\ln E, A, B$ with target $\ln\mu_l$; $C$ and $D$ by Nelder-Mead from 6 starts, parametrised so that they stay outside the range.

#### Viswanath-Natarajan, three coefficients - DUTT_PRASAD, VN3

```math
\log_{10} \mu_l = A + \frac{B}{C - T}
```

The equation of Viswanath and Natarajan (Viswanath, 1989), in cP (factor 0.001). The VN3 table agrees with Perry at the median, with a few rows off by up to a factor 3 (ethanol among them): this is why it comes after Perry, VDI and Dutt-Prasad.

**Regression:** for a fixed $C$, linear in $A, B$ with columns $(1,\ 1/(C - T))$; $C$ by Brent's method on $[-1000,\ 0.95\,T_{min}]$ K, so that $C - T$ never vanishes in the range.

#### Viswanath-Natarajan, two coefficients - VN2

```math
\log_{10} \mu_l = A + \frac{B}{T}
```

The shorter form of the same authors (Viswanath, 1989), in Pa s ([`equations.mu_VN2`](https://github.com/alandella/molprops/blob/main/src/molprops/equations.py#L120)). The table is in base 10, not in natural log: $10^{A + B/T}$ agrees with Perry (median ratio 1.001 over 115 points), while `Viswanath_Natarajan_2` of `chemicals`, also used by `thermo`, takes the exponential and is off by a factor 32-112.

**Regression:** linear in $A, B$ with columns $(1,\ 1/T)$.

### 7.7 Gas dynamic viscosity, $\mu_g$

Two sources. The estimate is that of the gas at low pressure.

| Source | Equation | Fitted | Returned |
|---|---|---|---|
| PERRY | DIPPR 102 | yes | `C1` `C2` `C3` `C4` |
| VDI_PPDS | DIPPR 100 (7.5) | yes | `A` `B` `C` `D` `E` |

**Sources not fitted:** none.

#### DIPPR 102 - PERRY

```math
\mu_g = \frac{C_1\, T^{C_2}}{1 + C_3/T + C_4/T^2}
```

The same equation (Green, 2008) is used for $k_g$ PERRY (7.9), with $k_g$ in place of $\mu_g$.

**Regression:** not separable in a useful way. A start from the power law ($C_3 = C_4 = 0$), linear in $\ln \mu_g$: $\ln \mu_g = \ln C_1 + C_2 \ln T$. Then all four coefficients by `scipy.optimize.least_squares` (trust-region reflective, [Branch, 1999](https://doi.org/10.1137/S1064827595289108)) on

```math
r_i = w_i \left[\ln C_1 + C_2 \ln T_i - \ln\!\left(1 + \frac{C_3}{T_i} + \frac{C_4}{T_i^2}\right) - \ln \mu_{g,i}\right],
```

with variable scales $(1,\ 1,\ \bar T,\ \bar T^2)$, $\bar T$ the mean temperature, and a large constant residual wherever the denominator is not positive, within at most 5000 evaluations: the default of 400 stopped fits already within 0.05% short of convergence, with a needless warning.

### 7.8 Liquid thermal conductivity, $k_l$

Two sources, both with DIPPR 100, described in 7.5.

| Source | Equation | Fitted | Returned |
|---|---|---|---|
| PERRY | DIPPR 100 (7.5) | yes | `C1` `C2` `C3` `C4` `C5` |
| VDI_PPDS | DIPPR 100 (7.5) | yes | `A` `B` `C` `D` `E` |

**Sources not fitted:** none.

### 7.9 Gas thermal conductivity, $k_g$

Two sources, with DIPPR 102, described in 7.7, and DIPPR 100, described in 7.5.

| Source | Equation | Fitted | Returned |
|---|---|---|---|
| PERRY | DIPPR 102 (7.7) | yes | `C1` `C2` `C3` `C4` |
| VDI_PPDS | DIPPR 100 (7.5) | yes | `A` `B` `C` `D` `E` |

**Sources not fitted:** none.

### 7.10 Surface tension, $\sigma$

Four sources, each with its own equation. That of VDI_PPDS is described in 7.2.

| Source | Equation | Fitted | Returned |
|---|---|---|---|
| MULERO | REFPROP | yes | `sigma0` `n0` `sigma1` `n1` `sigma2` `n2` |
| SOMAYAJULU2 | Somayajulu | yes | `A` `B` `C` |
| VDI_PPDS | DIPPR 106 with $E\,T_r^3$ (7.2) | yes | `A` `B` `C` `D` `E` |
| JASPER | Jasper | yes | `a` `b` |

**Sources not fitted:** none.

#### REFPROP - MULERO

```math
\sigma = \sum_{j=0}^{m-1} \sigma_j\, \tau^{\,n_j}, \qquad m \le 3
```

The equation of REFPROP ([Mulero, 2012](https://doi.org/10.1063/1.4768782)), with $T_c$ fixed. Mulero and Cachadina use one term for 80 of their 115 fluids, two for 24, three for 11; water has a negative second term.

**Regression:** the number of terms $m$ is increased step by step:

1. $m = 1$: linear in $\ln\sigma = \ln\sigma_0 + n_0 \ln\tau$.
2. $m = 2, 3$: for fixed exponents $\mathbf n$, linear in the $\sigma_j$ (columns $\tau^{n_j}$, target $\sigma$, relative weights); the exponents by Nelder-Mead from 3 starts around the one-term $n_0$.

A larger $m$ is kept only if it lowers $S$ by more than a factor 10, and only if the smaller $m$ is not already exact to rounding (relative $S$ above $10^{-24}$ per point), so that a curve well described by one term (the estimate, Sastri-Rao, [Sastri, 1995](https://doi.org/10.1016/0923-0467(94)02946-6), is a pure power of $\tau$) is not given spurious terms: between two sums of rounding noise, a factor 10 means nothing. Unused terms are returned as zeros.

#### Somayajulu - SOMAYAJULU2

```math
\sigma = \frac{A\,\tau^{5/4} + B\,\tau^{9/4} + C\,\tau^{13/4}}{1000}
```

A sum of three powers of $\tau$, with the coefficients in mN/m.

**Regression:** linear, with the shared fitter.

#### Jasper - JASPER

```math
\sigma = \frac{a - b\,(T - 273.15)}{1000}
```

A straight line in the temperature in °C ([Jasper, 1972](https://doi.org/10.1063/1.3253106)), with $a$ in mN/m.

**Regression:** linear, with target $1000\,\sigma$ and relative weights.

---

## 8. Goodness of fit

The returned `max_dev` is the largest relative deviation over all fitted points, curve and table point together, computed in the units of `PROPERTIES` by evaluating the fitted correlation with `chemicals`:

```math
\texttt{max\_dev} = \max_i \left| \frac{f_s(T_i;\hat{\boldsymbol\theta})}{y_i} - 1 \right| .
```

It measures how well the chosen equation can represent the estimated curve; it says nothing about the accuracy of the estimate itself against experiment. The fit minimises the sum of squares $S$, not the largest deviation, so a lower $S$ does not guarantee a lower `max_dev`. For Cyrene, PERRY, the real $C_5 = 5.642$ lowers both against the integer $C_5 = 6$: $S$ from $5.27\times10^{-5}$ to $3.73\times10^{-5}$, `max_dev` from 0.31% to 0.18%.

A `FitWarning` is given, once per fit, when `max_dev` is above `FIT_MAX_DEV` (5%, in [`constants.py`](https://github.com/alandella/molprops/blob/main/src/molprops/constants.py)), when a solver does not converge or ends at a bound of its search range, and when a requested `T_range` is narrowed to where the estimate has values. When the estimate has no value anywhere in the range, the `FitError` gives the first note of the estimate and the number of the others, e.g. `no liquid at 600.00 K, at or above T_nb (and 49 more notes)`.

**Results.** [`get_results`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py#L90) returns a `FitResults` (`molprops.FitResults`, a frozen dataclass); [`print_results`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py#L97) prints it as a table with the program name, the molecule (with its CAS once known) and the time, as [`print_data`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L442) does, and returns `None` ([`report.print_fit_results`](https://github.com/alandella/molprops/blob/main/src/molprops/report.py#L97), through the same [`print_log`](https://github.com/alandella/molprops/blob/main/src/molprops/report.py#L179) as [`print_table`](https://github.com/alandella/molprops/blob/main/src/molprops/report.py#L27)). With $n$ points (curve and table point, each with weight 1), $p$ fitted parameters that move the curve (`n_parameters`: neither the fixed columns nor the unused terms, the columns a fitter leaves at exactly 0, as REFPROP's spare terms, listed in `unused`), $e_i = f_s(T_i) - y_i$ in the unit of `PROPERTIES`, and $\nu = n - p$ degrees of freedom:

| Field | Definition | `None` when |
|---|---|---|
| `R2` | $1 - \sum e_i^2 / \sum (y_i - \bar y)^2$ | no spread in $y$ |
| `adj_R2` | $1 - (1 - R^2)(n - 1)/\nu$ | $\nu \le 0$ |
| `RMSE` | $\sqrt{\sum e_i^2 / n}$, in the unit of the property | |
| `MAE` | $\sum \lvert e_i \rvert / n$, in the unit of the property | |
| `AAD` | mean $\lvert e_i / y_i \rvert$ | |
| `max_dev` | largest $\lvert e_i / y_i \rvert$ | |
| `AIC` | $n \ln(\sum e_i^2 / n) + 2p$ | exact fit |
| `BIC` | $n \ln(\sum e_i^2 / n) + p \ln n$ | exact fit |
| `errors` | $\sigma = \sqrt{\operatorname{diag}\, s^2 (J^\top J)^{-1}}$ | see below |
| `intervals` | $\hat\theta \pm t_{0.975,\nu}\,\sigma$ | see below |
| `methods` | the estimation methods of the fitted curve | |
| `converged` | no fitter reported "no convergence" | |

- **`AIC` and `BIC`** are for Gaussian errors, with the constants dropped. An exact fit has $\sum e_i^2 = 0$.
- **`errors`** are the standard errors of the coefficients, and **`intervals`** their 95% intervals.
- **`methods`** are in the order of T: more than one where the estimate changes method within the range, as $\mu_l$.

`R2` is on $y$ itself, so for $P_{sat}$, which spans orders of magnitude, it is dominated by the largest values; `AAD` and `max_dev` are relative and are the better measure there. `max_dev` is the same number as in [`get_coefficients`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py#L81).

The uncertainties are linearised, from the relative residuals $r_i = e_i / y_i$: $J_{ij} = (\partial f_s(T_i)/\partial\theta_j)/y_i$ by central differences, with a step that moves the curve by $10^{-9}$ to $10^{-2}$ (relative), and $s^2 = \sum r_i^2 / \nu$. They describe how well the estimated curve determines each parameter, not the error of the estimate against experiment, and they ignore the weights of the actual fit (the table point, the transformed targets of section 5). They are `None`, with the reason in `uncertainty`, when $\nu \le 0$, when the Jacobian is not finite, or when it is singular (smallest to largest singular value below $10^{-10}$, after scaling the columns: a degenerate fit, e.g. PPDS9 with $C \approx 10^{16}$). A parameter that does not move the curve, such as the unused third term of REFPROP $\sigma$, has no error, the others keep theirs.

```python
from molprops import Molecule

ethanol = Molecule("Ethanol")
ethanol.from_smiles("CCO")
ethanol.add_dbdata("all")
ethanol.add_estimate("all")

ethanol.fit.print_results("P_sat", "PERRY")
```

**Output:**

```text
molprops v0.1.0

Ethanol (CAS 64-17-5)
P_sat fit, PERRY (dippr.EQ101)

T_range   : [205.88, 504.42] K
converged : yes
points    :  51
params    :   5
dof       :  46
methods   : RIEDEL_PLANK_MILLER
--------------------------------------------------------------
Parameter        Value   Std error  95% interval
--------------------------------------------------------------
C1          9.6110e+01  3.1782e-01  [ 9.5470e+01,  9.6749e+01]
C2         -8.3785e+03  1.1482e+01  [-8.4017e+03, -8.3554e+03]
C3         -1.0374e+01  4.9377e-02  [-1.0474e+01, -1.0275e+01]
C4          1.6872e-16  1.2081e-16  [-7.4461e-17,  4.1191e-16]
C5          5.7344e+00  1.1154e-01  [ 5.5098e+00,  5.9589e+00]
--------------------------------------------------------------
Stat     Value              Stat      Value
--------------------------------------------------------------
R2       0.999998           adj. R2   0.999997
RMSE     2.0409e+03 Pa      MAE       8.1788e+02 Pa
AAD      0.095%             max|dev|  0.402%
AIC      787.36             BIC       797.02
--------------------------------------------------------------

log generated at 2026-12-29 01:38:57
```

[`calc`](https://github.com/alandella/molprops/blob/main/src/molprops/fitting.py#L104) gives no value outside $[T_{min}, T_{max}]$ (`None`), the rule used for the databank in [`table_value`](https://github.com/alandella/molprops/blob/main/src/molprops/databank.py#L95): polynomial and exponential forms can diverge quickly outside the fitted range.

---

## 9. Limitations

- **Coefficients are not unique.** Several equations have nearly dependent terms (the polynomials; $C_3$, $C_4$ of DIPPR 106, which come out $\sim 10^{-13}$ for Cyrene). The curve is well determined, the individual coefficients may not be; compare curves, not coefficients.
- **Fixed critical constants.** $T_c$ (Wagner, DIPPR 105 and 106, REFPROP) and $P_c$ (Wagner) are the best values of the table, not fitted, and not returned. The coefficients are valid only together with those values: if they change, the fit changes, and [`molecule.fit`](https://github.com/alandella/molprops/blob/main/src/molprops/molecule.py#L194) is rebuilt.
- **Local minima.** The multi-term REFPROP and PPDS9 rely on Nelder-Mead from a few starts; a better minimum may exist.
- **Default range.** The liquid range is used for every property, also the gas ones ($C_p^{ig}$, $\mu_g$, $k_g$), which are defined beyond $T_c$: pass `T_range` for a wider range.
- **Not every source can be fitted.** TRC, ALIBAKHSHI, ANTOINE_EXTENDED, GHARAGHEIZI and ZABRANSKY give databank values but no fit (the paragraphs "Sources not fitted" in 7.1, 7.2, 7.4 and 7.5).
- **The fit reproduces the estimate, errors included.** It does not add information: its accuracy against experiment is that of the estimate.

---

## 10. References

- Ambrose, D.; Walton, J. (1989). Vapour pressures up to their critical temperatures of normal alkanes and 1-alkanols. *Pure and Applied Chemistry*, 61(8), 1395-1403. https://doi.org/10.1351/pac198961081395
- Antoine, C. (1888). Tensions des vapeurs; nouvelle relation entre les tensions et les temperatures. *Comptes Rendus de l'Académie des Sciences*, 107, 681-684.
- Bell, C.; et al. *chemicals*: chemical properties component of Chemical Engineering Design Library (ChEDL), version 1.5.2. https://github.com/CalebBell/chemicals
- Branch, M. A.; Coleman, T. F.; Li, Y. (1999). A subspace, interior, and conjugate gradient method for large-scale bound-constrained minimization problems. *SIAM Journal on Scientific Computing*, 21, 1-23. https://doi.org/10.1137/S1064827595289108
- Brent, R. P. (1973). *Algorithms for Minimization without Derivatives*, ch. 5. Prentice-Hall.
- Golub, G. H.; Pereyra, V. (1973). The differentiation of pseudo-inverses and nonlinear least squares problems whose variables separate. *SIAM Journal on Numerical Analysis*, 10, 413-432. https://doi.org/10.1137/0710036
- Golub, G. H.; Van Loan, C. F. (2013). *Matrix Computations*, 4th ed., ch. 5 (least squares, column scaling, SVD). Johns Hopkins University Press.
- Green, D. W.; Perry, R. H. (2008). *Perry's Chemical Engineers' Handbook*, 8th ed., section 2 (DIPPR equations 100-106). McGraw-Hill.
- Hall, K. (ed.) (1999-2001). *Landolt-Boernstein*, New Series IV/20, Vapor Pressure of Chemicals. Springer. https://doi.org/10.1007/b71086
- Jasper, J. J. (1972). The surface tension of pure liquid compounds. *Journal of Physical and Chemical Reference Data*, 1, 841-1010. https://doi.org/10.1063/1.3253106
- McGarry, J. (1983). Correlation and prediction of the vapor pressures of pure liquids over large pressure ranges. *Industrial & Engineering Chemistry Process Design and Development*, 22, 313-322. https://doi.org/10.1021/i200021a023
- Mulero, A.; Cachadina, I.; Parra, M. I. (2012). Recommended correlations for the surface tension of common fluids. *Journal of Physical and Chemical Reference Data*, 41, 043105. https://doi.org/10.1063/1.4768782
- Nelder, J. A.; Mead, R. (1965). A simplex method for function minimization. *The Computer Journal*, 7, 308-313. https://doi.org/10.1093/comjnl/7.4.308
- Poling, B. E.; Prausnitz, J. M.; O'Connell, J. P. (2001). *The Properties of Gases and Liquids*, 5th ed. McGraw-Hill. https://doi.org/10.1036/0070116822
- Rackett, H. G. (1970). Equation of state for saturated liquids. *Journal of Chemical & Engineering Data*, 15(4), 514-517. https://doi.org/10.1021/je60047a012
- Sastri, S. R. S.; Rao, K. K. (1995). A simple method to predict surface tension of organic liquids. *The Chemical Engineering Journal and the Biochemical Engineering Journal*, 59(2), 181-186. https://doi.org/10.1016/0923-0467(94)02946-6
- Thermodynamics Research Center (1994). *TRC Thermodynamic Tables*. Texas A&M University. Equation as implemented in `chemicals.heat_capacity.TRCCp`.
- Vetere, A. (1995). Methods to predict the vaporization enthalpies at the normal boiling temperature of pure compounds revisited. *Fluid Phase Equilibria*, 106(1-2), 1-10. https://doi.org/10.1016/0378-3812(94)02627-D
- Viswanath, D. S.; Natarajan, G. (1989). *Data Book on the Viscosity of Liquids*. Hemisphere.
- Wagner, W. (1973). New vapour pressure measurements for argon and nitrogen and a new method for establishing rational vapour pressure equations. *Cryogenics*, 13, 470-482. https://doi.org/10.1016/0011-2275(73)90003-9
- Watson, K. M. (1943). Thermodynamics of the liquid state. *Industrial & Engineering Chemistry*, 35(4), 398-406. https://doi.org/10.1021/ie50400a004
