import type { ChildUser, GuardianUser } from '../../auth/auth.types.js';
import { AppError } from '../errors/app-error.js';
import { assertSameChild, childScope, familyScope } from './scope.js';

const guardian: GuardianUser = {
  role: 'responsavel',
  id: 'g1',
  familyId: 'f1',
  email: 'a@b.com',
  name: 'Ana',
};
const child: ChildUser = {
  role: 'crianca',
  id: 'c1',
  childId: 'c1',
  familyId: 'f1',
  name: 'Lia',
  pairingId: 'p1',
};

describe('escopo por família', () => {
  it('responsável enxerga a família toda', () => {
    expect(familyScope(guardian)).toEqual({ familyId: 'f1' });
    expect(childScope(guardian)).toEqual({ familyId: 'f1' });
  });

  it('criança enxerga só as linhas dela', () => {
    expect(childScope(child)).toEqual({ familyId: 'f1', childId: 'c1' });
  });

  it('criança pedindo outra criança = 404', () => {
    expect(() => assertSameChild(child, 'c2')).toThrow(AppError);
    expect(() => assertSameChild(child, 'c1')).not.toThrow();
    expect(() => assertSameChild(guardian, 'c2')).not.toThrow();
  });
});
