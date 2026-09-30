import { reportService } from '../services/report.service.js';
import { reportQuerySchema } from '../validators/reports.validators.js';
import { notFound } from '../utils/errors.js';

const TREINTA_DIAS_MS = 30 * 24 * 60 * 60 * 1000;

// El MVP entrega structural_health. monthly_consumption es fase 2.
const GENERADORES = { structural_health: reportService.structuralHealth };

export const reportsController = {
  async generate(req, res) {
    const generador = GENERADORES[req.params.tipo];
    if (!generador) throw notFound(`Tipo de reporte no soportado: ${req.params.tipo}`);

    const { desde, hasta } = reportQuerySchema.parse(req.query);
    const hastaFecha = hasta ? new Date(hasta) : new Date();
    const desdeFecha = desde ? new Date(desde) : new Date(hastaFecha.getTime() - TREINTA_DIAS_MS);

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
