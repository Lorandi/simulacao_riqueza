import { formatarCentavos, type Centavos } from './money.ts'
import type { Participante } from './estado.ts'

/**
 * Texto do aviso do vencedor. Só afirma "todo o dinheiro inicial" quando o saldo dele
 * é igual ao total em centavos guardado ao iniciar a simulação.
 */
export function mensagemVencedor(vencedor: Participante, totalInicial: Centavos, noLimite?: number): string {
  if (noLimite !== undefined) {
    return `#${String(vencedor.id).padStart(2, '0')} venceu por maior saldo no limite de ${noLimite.toLocaleString('pt-BR')} rodadas, com ${formatarCentavos(vencedor.saldo)}`
  }
  const base = `#${String(vencedor.id).padStart(2, '0')} venceu com ${formatarCentavos(vencedor.saldo)}`
  return vencedor.saldo === totalInicial ? `${base} — todo o dinheiro inicial` : base
}
