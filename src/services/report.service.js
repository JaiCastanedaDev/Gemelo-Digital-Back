import PDFDocument from 'pdfkit';
import { dashboardService } from './dashboard.service.js';
import { alertRepository } from '../repositories/alert.repository.js';
import { deviceRepository } from '../repositories/device.repository.js';
import { deviceStatus } from './sensors.service.js';

const fecha = (d) => d.toISOString().slice(0, 19).replace('T', ' ') + ' UTC';

function escribirTabla(doc, encabezados, filas, anchos) {
  const izquierda = doc.page.margins.left;

  doc.font('Helvetica-Bold').fontSize(9);
  encabezados.forEach((h, i) => {
    doc.text(h, izquierda + anchos.slice(0, i).reduce((a, b) => a + b, 0), doc.y, {
      width: anchos[i], continued: i < encabezados.length - 1,
    });
  });
  doc.moveDown(0.5);

  doc.font('Helvetica').fontSize(9);
  for (const fila of filas) {
    const y = doc.y;
    fila.forEach((celda, i) => {
      doc.text(String(celda), izquierda + anchos.slice(0, i).reduce((a, b) => a + b, 0), y, {
        width: anchos[i],
      });
    });
    if (doc.y > doc.page.height - doc.page.margins.bottom - 40) doc.addPage();
  }
}

export const reportService = {
  /**
   * Devuelve un PDFDocument ya poblado. El controlador lo canaliza a la
   * respuesta con pipe(), de modo que el archivo nunca se materializa en memoria
   * ni en disco.
   */
  async structuralHealth({ buildingId, desde, hasta }) {
    const [resumen, alertas, devices] = await Promise.all([
      dashboardService.structural(buildingId),
      alertRepository.listInRange({ buildingId, category: 'structural', desde, hasta }),
      deviceRepository.listByCategory(buildingId, 'structural'),
    ]);

    const doc = new PDFDocument({ size: 'A4', margin: 48, info: {
      Title: 'Reporte de salud estructural',
      Author: 'Gemelo Digital',
    } });

    doc.font('Helvetica-Bold').fontSize(18).text('Reporte de salud estructural');
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(10)
      .text(`Conjunto: ${buildingId}`)
      .text(`Periodo: ${fecha(desde)} — ${fecha(hasta)}`)
      .text(`Generado: ${fecha(new Date())}`);
    doc.moveDown(1);

    doc.font('Helvetica-Bold').fontSize(32).text(`${resumen.structural_score} / 100`);
    doc.font('Helvetica').fontSize(10).text('Score estructural actual');
    doc.moveDown(1);

    doc.font('Helvetica-Bold').fontSize(12).text('Alertas estructurales del periodo');
    doc.moveDown(0.4);

    if (alertas.length === 0) {
      doc.font('Helvetica').fontSize(10).text('Sin alertas estructurales en el periodo.');
    } else {
      escribirTabla(
        doc,
        ['Código', 'Nivel', 'Sensor', 'Valor', 'Umbral', 'Fecha'],
        alertas.map((a) => [
          a.alertCode, a.level, a.deviceId,
          a.valueTriggered.toFixed(3), a.thresholdConfigured.toFixed(3),
          a.timestamp.toISOString().slice(0, 16).replace('T', ' '),
        ]),
        [95, 55, 130, 55, 55, 95]
      );
    }

    doc.moveDown(1.2);
    doc.font('Helvetica-Bold').fontSize(12).text('Sensores estructurales');
    doc.moveDown(0.4);

    escribirTabla(
      doc,
      ['Sensor', 'Zona', 'Estado', 'Última lectura'],
      devices.map((d) => [
        d.deviceId, d.zone, deviceStatus(d, []),
        d.lastSeenAt ? d.lastSeenAt.toISOString().slice(0, 16).replace('T', ' ') : 'nunca',
      ]),
      [190, 110, 80, 105]
    );

    doc.end();
    return doc;
  },
};
