import { ingestService } from '../services/ingest.service.js';
import { ingestPayloadSchema } from '../validators/ingest.validators.js';

export const ingestController = {
  async ingest(req, res) {
    const parsed = ingestPayloadSchema.parse(req.body);
    const payloads = Array.isArray(parsed) ? parsed : [parsed];

    const result = await ingestService.ingest({ device: req.device, payloads });

    req.audit = {
      action: 'reading.ingest',
      entityType: 'Device',
      entityId: req.device.deviceId,
      context: { accepted: result.accepted, duplicates: result.duplicates },
    };

    res.status(202).json({
      accepted: result.accepted,
      duplicates: result.duplicates,
      alerts_generated: result.alertsGenerated,
    });
  },
};
