import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/Section";
import { Contato, Documento, Secao } from "@/components/legal/Documento";

export const metadata: Metadata = {
  title: "Termos de serviço",
  description: "Regras de uso da MABEL, o bot e o portal da comunidade SpacePonies.",
};

export default function TermosPage() {
  return (
    <>
      <PageHeader kicker="MABEL" title="Termos de serviço" description="As regras para usar o bot MABEL no Discord e o portal mabelspace.com.br." />
      <Documento>
        <Secao titulo="1. O que é a MABEL">
          <p>
            A MABEL é um projeto da comunidade <strong>SpacePonies</strong>. Ela tem duas partes: o <strong>bot</strong> do Discord, com alertas de eventos, tickets,
            moderação, salas de voz, grupos, sorteios e painéis de cargos, e o <strong>portal</strong> mabelspace.com.br, com informações e ferramentas de AION 2 e
            o painel para administrar o bot.
          </p>
          <p>
            Ao adicionar o bot a um servidor, entrar com o Discord no portal ou usar qualquer uma das ferramentas, você concorda com estes termos e com a{" "}
            <Link href="/privacidade" className="text-ember hover:underline">
              política de privacidade
            </Link>
            .
          </p>
        </Secao>

        <Secao titulo="2. Sem vínculo oficial">
          <p>
            A MABEL não é oficial nem tem ligação com os donos ou publicadores de AION 2. Nomes, imagens e marcas do jogo pertencem aos seus donos e aparecem aqui só
            para identificar o conteúdo.
          </p>
          <p>
            Horários, receitas, cálculos e outras informações do jogo são mantidos pela comunidade e podem estar desatualizados ou errados. Na dúvida, vale sempre o
            que aparece dentro do jogo.
          </p>
        </Secao>

        <Secao titulo="3. Uso aceitável">
          <p>Ao usar a MABEL, você se compromete a não:</p>
          <ul>
            <li>usar o bot ou o portal para assediar, ameaçar, enganar ou prejudicar outras pessoas;</li>
            <li>publicar pelo portal conteúdo ilegal, ofensivo ou que não seja seu, como em marcadores do mapa, receitas ou imagens;</li>
            <li>tentar acessar áreas, dados ou servidores que não são seus, nem burlar as permissões do painel;</li>
            <li>sobrecarregar, copiar em massa ou atacar o portal ou o bot, inclusive com robôs ou scripts;</li>
            <li>usar a MABEL de um jeito que viole os Termos de Serviço ou as Diretrizes da Comunidade do Discord.</li>
          </ul>
        </Secao>

        <Secao titulo="4. Responsabilidade dos administradores">
          <p>
            Quem adiciona a MABEL a um servidor e configura os módulos, como moderação automática, registros de eventos, boas-vindas e tickets, é responsável pelo uso
            dessas funções no próprio servidor. Isso inclui avisar os membros quando houver registros de mensagens ou de ações de moderação.
          </p>
        </Secao>

        <Secao titulo="5. Conteúdo enviado por você">
          <p>
            Personagens, marcadores do mapa, receitas, ícones e mensagens que você cadastra continuam sendo seus. Ao enviá-los, você permite que a MABEL os guarde e
            mostre no portal e no Discord para que as funções funcionem. A staff pode editar ou remover conteúdo que quebre estes termos.
          </p>
        </Secao>

        <Secao titulo="6. Disponibilidade">
          <p>
            A MABEL é mantida por voluntários e é oferecida como está, sem garantia de funcionamento contínuo. Funções podem mudar, ficar fora do ar ou ser
            encerradas. Não nos responsabilizamos por perdas causadas por falhas, atrasos de alertas ou informações erradas.
          </p>
        </Secao>

        <Secao titulo="7. Suspensão">
          <p>Podemos bloquear o acesso ao portal ou remover o bot de um servidor quando houver abuso ou quebra destes termos.</p>
        </Secao>

        <Secao titulo="8. Mudanças nestes termos">
          <p>
            Estes termos podem ser atualizados. A data no topo da página mostra a versão em vigor. Continuar usando a MABEL depois de uma mudança significa aceitar a
            nova versão.
          </p>
        </Secao>

        <Secao titulo="9. Contato">
          <p>
            Dúvidas sobre estes termos podem ser enviadas à staff pelo <Contato />.
          </p>
        </Secao>
      </Documento>
    </>
  );
}
