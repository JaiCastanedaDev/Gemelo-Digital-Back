/**
 * Alcance por torre. `undefined` = todo el conjunto, `null` = zonas comunes
 * (towerId nulo) y un string = esa torre. Vive en utils para que repositorios y
 * servicios lo compartan sin dependerse entre sí.
 */
export const towerWhere = (scope) => (scope === undefined ? {} : { towerId: scope });
