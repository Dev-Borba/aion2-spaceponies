import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/Section";
import { Contato, Documento, Secao } from "@/components/legal/Documento";

export const metadata: Metadata = {
  title: "Política de privacidade",
  description: "Quais dados a MABEL, o bot e o portal da comunidade SpacePonies, guarda, para quê e como pedir a exclusão.",
};

export default function PrivacidadePage() {
  return (
    <>
      <PageHeader kicker="MABEL" title="Política de privacidade" description="Quais dados o bot MABEL e o portal mabelspace.com.br usam, para quê e como pedir a exclusão." />
      <Documento>
        <Secao titulo="1. Quem cuida dos dados">
          <p>
            A MABEL é mantida pela comunidade <strong>SpacePonies</strong>. Esta política vale para o bot do Discord e para o portal mabelspace.com.br, e segue a Lei
            Geral de Proteção de Dados (LGPD, Lei 13.709/2018). Veja também os{" "}
            <Link href="/termos" className="text-ember hover:underline">
              termos de serviço
            </Link>
            .
          </p>
        </Secao>

        <Secao titulo="2. Login com Discord no portal">
          <p>
            Para entrar no portal, você usa o login do Discord. Ele pede só duas permissões: <strong>identify</strong> (seu ID, nome de usuário, nome de exibição e
            avatar) e <strong>guilds</strong> (a lista de servidores em que você está). O portal nunca recebe seu e-mail nem sua senha, não lê suas mensagens e não age
            em seu nome.
          </p>
          <p>
            Esses dados ficam num <strong>cookie de sessão criptografado</strong> no seu navegador, que dura até 7 dias ou até você sair. A lista de servidores é usada
            na hora, para saber quais servidores você pode administrar e se você faz parte da SpacePonies, e não é guardada.
          </p>
        </Secao>

        <Secao titulo="3. O que o portal guarda">
          <ul>
            <li>
              <strong>Personagens que você cadastra:</strong> nome, região, servidor, facção, classe, nível, poder de combate e se o personagem aparece em público,
              ligados ao seu ID do Discord. O portal também guarda o histórico de nível e poder de combate e confere esses dados na ficha pública oficial do jogo.
            </li>
            <li>
              <strong>Conteúdo que você cria:</strong> marcadores do mapa, receitas e ícones, com o seu ID do Discord como autor.
            </li>
            <li>
              <strong>Configurações do bot</strong> que administradores salvam pelo painel, com o ID de quem salvou e um histórico das alterações.
            </li>
            <li>
              <strong>Dados públicos do jogo:</strong> fichas públicas de personagens de AION 2 (nome, classe, nível e equipamentos) usadas no ranking, na legião e no
              catálogo de itens.
            </li>
          </ul>
          <p>
            Algumas preferências, como região, fuso horário, eventos marcados e listas das calculadoras, ficam só no <strong>armazenamento local do seu navegador</strong>{" "}
            e não são enviadas para nós.
          </p>
        </Secao>

        <Secao titulo="4. O que o bot guarda nos servidores do Discord">
          <ul>
            <li>configurações de cada servidor, como canais, cargos, mensagens, painéis e alertas;</li>
            <li>IDs do Discord de quem participa de algumas funções: quem abre ou fecha um ticket (e o nome dele), donos de salas de voz temporárias, membros de grupos e
              ganhadores de sorteios;</li>
            <li>casos de moderação (advertências, castigos, expulsões e banimentos), com o membro, o motivo e quem aplicou;</li>
            <li>um registro das ações feitas pelo painel e pelo bot.</li>
          </ul>
          <p>
            O bot <strong>lê o texto das mensagens</strong> na hora em que elas são enviadas, só para as funções que o servidor ligou: respostas automáticas, regras de
            moderação automática e o registro de mensagens editadas ou apagadas. Esse registro é publicado num canal escolhido pela staff do servidor. O bot{" "}
            <strong>não guarda o texto das mensagens</strong> no banco de dados.
          </p>
        </Secao>

        <Secao titulo="5. Para que usamos">
          <p>
            Só para fazer a MABEL funcionar: mostrar seus personagens e rankings, guardar o que você cria, aplicar as configurações e a moderação de cada servidor,
            enviar alertas e manter a segurança do portal. Não vendemos dados, não usamos ferramentas de análise ou de anúncios e não compartilhamos dados com
            terceiros.
          </p>
          <p>
            Os dados ficam num servidor contratado pela SpacePonies. As imagens oficiais do jogo, como ícones de itens, são carregadas dos servidores oficiais do
            jogo, que podem ver o endereço IP de quem abre a página, como acontece em qualquer site.
          </p>
        </Secao>

        <Secao titulo="6. Quanto tempo guardamos">
          <p>
            Guardamos os dados enquanto forem necessários para a função a que servem. Você pode apagar seus personagens a qualquer momento pelo portal. Quando o bot é
            removido de um servidor, as configurações daquele servidor podem ser apagadas a pedido da staff.
          </p>
        </Secao>

        <Secao titulo="7. Seus direitos">
          <p>
            Pela LGPD, você pode pedir para ver, corrigir ou apagar os dados ligados ao seu ID do Discord, ou tirar dúvidas sobre eles. É só falar com a staff pelo{" "}
            <Contato />. Para sair do portal, use a opção de sair, que apaga o cookie de sessão.
          </p>
        </Secao>

        <Secao titulo="8. Menores de idade">
          <p>A MABEL segue as regras de idade do Discord. Não coletamos de propósito dados de quem não pode ter uma conta no Discord.</p>
        </Secao>

        <Secao titulo="9. Mudanças nesta política">
          <p>Esta política pode ser atualizada quando a MABEL mudar. A data no topo da página mostra a versão em vigor.</p>
        </Secao>
      </Documento>
    </>
  );
}
