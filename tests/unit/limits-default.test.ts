import { describe, expect, it } from 'vitest';
import { handleCheckRequest, MAX_BODY_BYTES } from '@/lib/checker/handle-request';
import { createCertChecker } from '@/lib/checker/service';
import { LIST_DOMAIN_LIMIT, REQUEST_DOMAIN_LIMIT } from '@/lib/config/limits';
import { isListFull } from '@/lib/domains/plan-add';

describe('Requirement 4.15: valores por defecto', () => {
  it('Req 4.15: los dos límites valen 50', () => {
    expect(LIST_DOMAIN_LIMIT).toBe(50);
    expect(REQUEST_DOMAIN_LIMIT).toBe(50);
    expect(isListFull(49)).toBe(false);
    expect(isListFull(50)).toBe(true);
  });

  it('Req 9.2: la API rechaza 51 dominios', async () => {
    const checker = createCertChecker({ now: () => new Date(), check: async () => Promise.reject(new Error('no')) });
    const domains = Array.from({ length: 51 }, (_, i) => `d${i}.example.com`);
    expect((await handleCheckRequest(JSON.stringify({ domains }), checker)).status).toBe(400);
  });

  it('el tamaño máximo del cuerpo sigue en 20 KB con 50 dominios', () => {
    expect(MAX_BODY_BYTES).toBe(20_000);
  });
});
