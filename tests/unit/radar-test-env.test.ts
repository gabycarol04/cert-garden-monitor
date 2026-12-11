import { describe, expect, it } from 'vitest';
import playwrightConfig from '../../playwright.config';

describe('cert-radar Requirement 2.5: las pruebas nunca usan la Fuente CT real', () => {
  it('Req 2.5: Vitest corre sin CT_SOURCE_URL, aunque esté en la terminal', () => {
    expect(process.env.CT_SOURCE_URL).toBe('');
  });

  it('Req 2.5 y 10.16: el servidor de Playwright arranca sin CT_SOURCE_URL y con un cupo por IP alto', () => {
    const webServer = playwrightConfig.webServer;
    const server = Array.isArray(webServer) ? webServer[0] : webServer;
    expect(server?.env).toEqual({ CT_SOURCE_URL: '', RADAR_SESSIONS_PER_IP_PER_MIN: '1000' });
  });
});
