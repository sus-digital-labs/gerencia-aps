import { describe, expect, it } from "vitest";
import { DEFAULT_RBAC_MATRIX } from "@shared/rbac";
import { approvalScope, coversAll, isNurseCbo, mayChooseProfile, mayListAccount, mayManageAccount, nurseMayConfirm, requestUnits, sharedUnit } from "./approval";
import type { PecIdentity } from "./pec-identity";

const assignment = (cnes: string, cbo: string | null) => ({ cnes, unit: `UBS ${cnes}`, ine: null, cbo, profession: null, profiles: [], resources: [] });
const identity = (...assignments: ReturnType<typeof assignment>[]): PecIdentity => ({ professionalId: "1", name: "Pessoa", assignments });
const user = (profile: keyof typeof DEFAULT_RBAC_MATRIX, pecIdentity?: PecIdentity, cnes: string | null = null) =>
  ({ role: "user" as const, rbacProfileId: profile, permissions: [...DEFAULT_RBAC_MATRIX[profile]], pecIdentity, cnes });

describe("Aprovação de cadastros por escopo", () => {
  it("reconhece a família CBO 2235 como enfermagem de nível superior", () => {
    expect(isNurseCbo("223505")).toBe(true);
    expect(isNurseCbo("2235-65")).toBe(true);
    expect(isNurseCbo("322205")).toBe(false);
    expect(isNurseCbo(null)).toBe(false);
  });

  it("superadmin e Administrador e-SUS PEC aprovam qualquer solicitação do município", () => {
    expect(approvalScope({ role: "admin" })).toEqual({ all: true, chooseProfile: true });
    const admin = approvalScope(user("admin_esus_pec"));
    expect(admin?.all).toBe(true);
    expect(sharedUnit(admin, ["9999999"])).toBe("");
  });

  it("a enfermeira aprova só onde está lotada como enfermeira, com o perfil proposto", () => {
    const nurse = approvalScope(user("enfermeiro", identity(assignment("1111111", "223565"), assignment("2222222", "322205"))));
    expect(nurse).toMatchObject({ all: false, units: ["1111111"], managerUnits: [] });
    expect(sharedUnit(nurse, ["1111111", "3333333"])).toBe("1111111");
    expect(sharedUnit(nurse, ["2222222"])).toBeNull();
    expect(mayChooseProfile(nurse!, ["1111111"])).toBe(false);
    expect(nurseMayConfirm("medico")).toBe(true);
    expect(nurseMayConfirm("gerente_coordenador")).toBe(false);
    expect(nurseMayConfirm(undefined)).toBe(false);
  });

  it("a gerência com gestão de usuários fica nas próprias unidades e escolhe o perfil", () => {
    const manager = approvalScope(user("gerente_coordenador", identity(assignment("4444444", "131210")), "4444444"));
    expect(manager).toMatchObject({ all: false, units: ["4444444"], managerUnits: ["4444444"] });
    expect(mayChooseProfile(manager!, ["4444444"])).toBe(true);
    expect(sharedUnit(manager, ["5555555"])).toBeNull();
  });

  it("nega por padrão a quem não gere usuários nem é enfermeira", () => {
    expect(approvalScope(user("medico", identity(assignment("1111111", "225142"))))).toBeNull();
    expect(approvalScope(user("acs", identity(assignment("1111111", "515105"))))).toBeNull();
    expect(approvalScope(user("enfermeiro"))).toBeNull();
    expect(approvalScope(null)).toBeNull();
  });

  it("as unidades da solicitação vêm do vínculo atual no PEC quando ele é informado", () => {
    const target = { cnes: "1111111", pecSnapshot: identity(assignment("1111111", "225142")) };
    expect(requestUnits(target)).toEqual(["1111111"]);
    // Transferido para outra unidade: vale só o vínculo de hoje, não a unidade gravada no cadastro.
    expect(requestUnits(target, identity(assignment("2222222", "225142")))).toEqual(["2222222"]);
    expect(requestUnits({ cnes: "3333333" })).toEqual(["3333333"]);
  });

  it("só decide quem responde por todas as lotações do profissional", () => {
    const nurse = approvalScope(user("enfermeiro", identity(assignment("1111111", "223565"))));
    expect(coversAll(nurse, ["1111111"])).toBe(true);
    // Médico lotado na unidade da enfermeira e em outra: a conta ativada leria as duas, então fica com a administração.
    expect(coversAll(nurse, ["1111111", "9999999"])).toBe(false);
    expect(coversAll(nurse, [])).toBe(false);
    expect(coversAll(approvalScope({ role: "admin" }), ["1111111", "9999999"])).toBe(true);
  });

  it("a gestão de unidade só edita contas inteiramente nas suas unidades e lista as que tocam suas unidades", () => {
    const manager = user("gerente_coordenador", identity(assignment("4444444", "131210")), "4444444");
    expect(mayManageAccount(manager, ["4444444"])).toBe(true);
    expect(mayManageAccount(manager, ["4444444", "5555555"])).toBe(false);
    expect(mayManageAccount(manager, ["5555555"])).toBe(false);
    expect(mayListAccount(manager, ["4444444", "5555555"])).toBe(true);
    expect(mayListAccount(manager, ["5555555"])).toBe(false);
    const nurse = user("enfermeiro", identity(assignment("4444444", "223565")));
    expect(mayManageAccount(nurse, ["4444444"])).toBe(false);
    expect(mayManageAccount({ role: "admin" }, ["5555555"])).toBe(true);
    expect(mayManageAccount(user("admin_esus_pec"), ["5555555"])).toBe(true);
  });
});
