import { reportService } from '../services/report.service.js';
import { reportQuerySchema } from '../validators/reports.validators.js';
import { notFound, unprocessable } from '../utils/errors.js';

const DIA_MS = 24 * 60 * 60 * 1000;
const TREINTA_DIAS_MS = 30 * DIA_MS;
// Un reporte se arma en memoria: se acota el rango para que un parámetro no lo desborde.
const MAX_RANGO_MS = 366 * DIA_MS;

// El MVP entrega structural_health. monthly_consumption es fase 2.
const GENERADORES = { structural_health: reportService.structuralHealth };

export const reportsController = {
  async generate(req, res) {
    const generador = GENERADORES[req.params.tipo];
    if (!generador) throw notFound(`Tipo de reporte no soportado: ${req.params.tipo}`);

    const { desde, hasta } = reportQuerySchema.parse(req.query);
    const hastaFecha = hasta ? new Date(hasta) : new Date();
    const desdeFecha = desde ? new Date(desde) : new Date(hastaFecha.getTime() - TREINTA_DIAS_MS);

    if (desdeFecha > hastaFecha) throw unprocessable('desde debe ser anterior a hasta');
    if (hastaFecha - desdeFecha > MAX_RANGO_MS) throw unprocessable('El rango máximo de un reporte es de 366 días');

    const doc = await generador({
      buildingId: req.user.buildingId,
      desde: desdeFecha,
      hasta: hastaFecha,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${req.params.tipo}-${hastaFecha.toISOString().slice(0, 10)}.pdf"`
    );

    doc.pipe(res);
  },
};
