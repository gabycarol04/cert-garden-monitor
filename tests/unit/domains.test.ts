import { describe, expect, it } from 'vitest';
import { parseTarget, splitDomainInput, targetKey } from '@/lib/domains/parse';

describe('Requirement 4: normalización de dominios', () => {
  it('Req 4.3: extrae el dominio de una URL completa', () => {
    expect(parseTarget('https://github.com/usuario')).toEqual({ host: 'github.com', port: 443 });
    expect(parseTarget('http://user@Ejemplo.com/a?b#c')).toEqual({ host: 'ejemplo.com', port: 443 });
  });

  it('Req 4.4: usa el puerto indicado o 443', () => {
    expect(parseTarget('ejemplo.com:8443')).toEqual({ host: 'ejemplo.com', port: 8443 });
    expect(parseTarget('https://ejemplo.com:8443/ruta')).toEqual({ host: 'ejemplo.com', port: 8443 });
    expect(targetKey({ host: 'ejemplo.com', port: 8443 })).toBe('ejemplo.com:8443');
    expect(targetKey({ host: 'ejemplo.com', port: 443 })).toBe('ejemplo.com');
  });

  it('acepta subdominios, punto final y dominios internacionalizados', () => {
    expect(parseTarget('sub.dominio.co.uk.')).toEqual({ host: 'sub.dominio.co.uk', port: 443 });
    expect(parseTarget('xn--bcher-kva.example')).toEqual({ host: 'xn--bcher-kva.example', port: 443 });
  });

  it.each(['', 'localhost', 'no es dominio', '192.168.1.1', 'ejemplo', '-mal.com', 'a..b.com', 'ejemplo.com:0', 'ejemplo.com:70000'])(
    'Req 4.5: rechaza "%s"',
    (text) => {
      expect(parseTarget(text)).toBeNull();
    },
  );

  it('Req 4.2: separa por saltos de línea, comas y espacios', () => {
    expect(splitDomainInput('a.com\nb.com, c.com d.com\r\ne.com')).toEqual(['a.com', 'b.com', 'c.com', 'd.com', 'e.com']);
  });
});
