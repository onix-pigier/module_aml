// RG 22 : un pays actif sans règle technique de liste noire empêche le démarrage (configuration
// incomplète détectée au déploiement, pas à la première partie listée).
import { Test } from '@nestjs/testing';
import pg from 'pg';
import { AppModule } from '../../src/app.module.js';
import { URL_BASE_TEST } from '../../vitest.config.e2e.js';

describe('Configuration : règle technique de liste noire par pays', () => {
  const base = new pg.Client({ connectionString: URL_BASE_TEST });
  beforeAll(() => base.connect());
  afterAll(async () => {
    await base.query(`DELETE FROM pays WHERE "code_Pays" = 'ZZ'`);
    await base.end();
  });

  it('démarrage refusé si un pays actif n’a pas de règle R_LISTE_NOIRE, avec le pays en cause', async () => {
    await base.query(`INSERT INTO pays ("code_Pays", "lib_Pays", "dev_Pays", "stat_Pays") VALUES ('ZZ', 'Pays de test', 'USD', 'ACTIF')`);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    try {
      await expect(app.init()).rejects.toThrow(/Pays actifs sans règle technique de liste noire \(RG 22\) : ZZ\./);
    } finally {
      await app.close().catch(() => undefined);
    }
  });

  it('avec la règle technique, le démarrage passe', async () => {
    await base.query(
      `INSERT INTO regle_aml ("code_Reg", "fam_Reg", "int_Reg", "perim_Reg", "moment_Reg", "conseq_Reg", "stat_Reg", "code_Pays")
       VALUES ('R_LISTE_NOIRE_ZZ', 'INTERNE', 'Partie en liste noire', 'TOUS', 'AVANT', 'BLOQUER', 'ACTIF', 'ZZ')`,
    );
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    try {
      await app.init();
    } finally {
      await app.close();
      await base.query(`DELETE FROM regle_aml WHERE "code_Reg" = 'R_LISTE_NOIRE_ZZ'`);
    }
  });
});
