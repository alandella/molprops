// The molecules of the box on the Overview, with values in SI, so that it works before Python has loaded.
// The values are those of molprops 0.1.0: python tests/overview_examples.py writes them again.

const file = (name) => new URL(`../assets/examples/${name}.svg`, import.meta.url).href;

// T: that of the rows that depend on it, K. rows: { key: [DB Data, Est Data] }, null where there is no value
export const EXAMPLES = [
	{
		name: 'Ethanol', smiles: 'CCO', formula: 'C2H6O', mm: 46.069, T: 298.15, svg: file('ethanol'),
		rows: { T_c: [514.71, 520.1661163], T_nb: [351.5704417, 337.54], P_sat: [7924.053488, 7522.241364], v_ls: [5.861979022e-05, 5.861979022e-05], Cp_l: [112.342386, 159.7984244] }
	},
	{
		name: 'Phenol', smiles: 'Oc1ccccc1', formula: 'C6H6O', mm: 94.113, T: 333.15, svg: file('phenol'),
		rows: { T_c: [694.2, 695.3912549], T_nb: [454.95, 439.2], P_sat: [657.7635037, 783.1565721], v_ls: [9.035953422e-05, 9.035953422e-05], Cp_l: [207.5317715, 190.9363824] }
	},
	{
		name: 'Toluene', smiles: 'Cc1ccccc1', formula: 'C7H8', mm: 92.141, T: 298.15, svg: file('toluene'),
		rows: { T_c: [591.75, 593.8915074], T_nb: [383.7457531, 386.44], P_sat: [3803.902983, 3832.869607], v_ls: [0.0001066522917, 0.0001066522917], Cp_l: [156.5126836, 161.2377479] }
	},
	{
		name: 'Methyl anthranilate', smiles: 'COC(=O)c1ccccc1N', formula: 'C8H9NO2', mm: 151.165, T: 298.15, svg: file('methyl-anthranilate'),
		rows: { T_c: [773.28609, 750.7280743], T_nb: [529.15, 545.05], P_sat: [null, 0.6574732802], v_ls: [null, 0.0001121619504], Cp_l: [null, 277.7615111] }
	},
	{
		name: 'Ethyl nicotinate', smiles: 'CCOC(=O)c1cccnc1', formula: 'C8H9NO2', mm: 151.165, T: 298.15, svg: file('ethyl-nicotinate'),
		rows: { T_c: [747.58837, 708.7345426], T_nb: [494.15, 521.24], P_sat: [null, 8.339465077], v_ls: [null, 0.0001211563498], Cp_l: [null, 238.6766558] }
	},
	{
		name: '2-Nitrotoluene', smiles: 'Cc1ccccc1[N+](=O)[O-]', formula: 'C7H7NO2', mm: 137.138, T: 298.15, svg: file('2-nitrotoluene'),
		rows: { T_c: [720, 721.4311231], T_nb: [494.05, 543.26], P_sat: [16.82477276, 17.65395624], v_ls: [0.000118408817, 0.000118408817], Cp_l: [null, 222.0457343] }
	}
];
