import { SecretCipher } from './secret-box.js';

describe('SecretCipher', () => {
  const cipher = new SecretCipher('x'.repeat(32));

  it('cifra e decifra, e o texto cifrado não revela o original', () => {
    const encrypted = cipher.encrypt('sk-ant-segredo');
    expect(encrypted).not.toContain('segredo');
    expect(cipher.decrypt(encrypted)).toBe('sk-ant-segredo');
  });

  it('cada cifra usa um iv novo', () => {
    expect(cipher.encrypt('a')).not.toBe(cipher.encrypt('a'));
  });

  it('com outra chave ou adulterado, não decifra', () => {
    const encrypted = cipher.encrypt('sk-ant-segredo');
    expect(() => new SecretCipher('y'.repeat(32)).decrypt(encrypted)).toThrow();
    const raw = Buffer.from(encrypted, 'base64');
    raw[raw.length - 1] ^= 1;
    expect(() => cipher.decrypt(raw.toString('base64'))).toThrow();
  });
});
