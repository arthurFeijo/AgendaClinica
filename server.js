const express = require('express');
const cors    = require('cors');
const fs      = require('fs');
const path    = require('path');

const app  = express();
const PORT = 3000;

const ARQUIVO_CONSULTAS = path.join(__dirname, 'consultas.json');
const ARQUIVO_USUARIOS  = path.join(__dirname, 'usuarios.json');

// ── Middlewares ───────────────────────────────────────────────────────────────

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

// ── Funções auxiliares ────────────────────────────────────────────────────────

function lerConsultas() {
    return JSON.parse(fs.readFileSync(ARQUIVO_CONSULTAS, 'utf-8'));
}

function salvarConsultas(consultas) {
    fs.writeFileSync(ARQUIVO_CONSULTAS, JSON.stringify(consultas, null, 4));
}

function lerUsuarios() {
    return JSON.parse(fs.readFileSync(ARQUIVO_USUARIOS, 'utf-8'));
}

function salvarUsuarios(usuarios) {
    fs.writeFileSync(ARQUIVO_USUARIOS, JSON.stringify(usuarios, null, 4));
}

function gerarId(lista) {
    if (lista.length === 0) return 1;
    return Math.max(...lista.map(item => item.id)) + 1;
}

function usuarioSemSenha(u) {
    const { senha, ...resto } = u;
    return resto;
}

// ── Rotas de autenticação ─────────────────────────────────────────────────────

// POST /login
app.post('/login', (req, res) => {
    try {
        const { email, senha } = req.body;
        if (!email || !senha) {
            return res.status(400).json({ mensagem: 'E-mail e senha são obrigatórios.' });
        }
        const usuario = lerUsuarios().find(u => u.email === email && u.senha === senha);
        if (!usuario) {
            return res.status(401).json({ mensagem: 'E-mail ou senha incorretos.' });
        }
        res.json(usuarioSemSenha(usuario));
    } catch (e) {
        res.status(500).json({ mensagem: 'Erro ao realizar o login.' });
    }
});

// POST /recuperar-senha — simula envio de e-mail (apenas verifica se o e-mail existe)
app.post('/recuperar-senha', (req, res) => {
    try {
        const { email } = req.body;
        if (!email) {
            return res.status(400).json({ mensagem: 'Informe o e-mail.' });
        }
        // Responde sempre com sucesso para não revelar quais e-mails existem
        // (prática padrão de segurança)
        res.json({ mensagem: 'Se este e-mail estiver cadastrado, você receberá as instruções em breve.' });
    } catch (e) {
        res.status(500).json({ mensagem: 'Erro ao processar a solicitação.' });
    }
});

// ── Rotas de usuários ─────────────────────────────────────────────────────────

// POST /usuarios — cadastro público (perfil sempre paciente)
app.post('/usuarios', (req, res) => {
    try {
        const { nome, email, senha, telefone } = req.body;
        if (!nome || !email || !senha) {
            return res.status(400).json({ mensagem: 'Nome, e-mail e senha são obrigatórios.' });
        }
        const usuarios = lerUsuarios();
        if (usuarios.find(u => u.email === email)) {
            return res.status(409).json({ mensagem: 'Este e-mail já está cadastrado.' });
        }
        const novoUsuario = {
            id: gerarId(usuarios),
            nome, email, senha,
            perfil:   'paciente',
            telefone: telefone || '',
        };
        usuarios.push(novoUsuario);
        salvarUsuarios(usuarios);
        res.status(201).json(usuarioSemSenha(novoUsuario));
    } catch (e) {
        res.status(500).json({ mensagem: 'Erro ao cadastrar o usuário.' });
    }
});

// GET /usuarios/pacientes — lista pacientes para busca do recepcionista
app.get('/usuarios/pacientes', (req, res) => {
    try {
        const pacientes = lerUsuarios()
            .filter(u => u.perfil === 'paciente')
            .map(usuarioSemSenha);
        res.json(pacientes);
    } catch (e) {
        res.status(500).json({ mensagem: 'Erro ao buscar pacientes.' });
    }
});

// GET /usuarios/medicos — lista médicos cadastrados para o formulário de agendamento
app.get('/usuarios/medicos', (req, res) => {
    try {
        const medicos = lerUsuarios()
            .filter(u => u.perfil === 'medico')
            .map(u => ({ id: u.id, nome: u.nome, especialidade: u.especialidade || '' }));
        res.json(medicos);
    } catch (e) {
        res.status(500).json({ mensagem: 'Erro ao buscar médicos.' });
    }
});

// ── Rotas de consultas ────────────────────────────────────────────────────────

// GET /consultas
app.get('/consultas', (req, res) => {
    try {
        let consultas = lerConsultas();
        if (req.query.pacienteId) {
            consultas = consultas.filter(c => c.pacienteId === parseInt(req.query.pacienteId));
        }
        if (req.query.medicoNome) {
            const nome = req.query.medicoNome.toLowerCase();
            consultas  = consultas.filter(c => c.medico.toLowerCase() === nome);
        }
        res.json(consultas);
    } catch (e) {
        res.status(500).json({ mensagem: 'Erro ao ler as consultas.' });
    }
});

// GET /consultas/:id
app.get('/consultas/:id', (req, res) => {
    try {
        const consulta = lerConsultas().find(c => c.id === parseInt(req.params.id));
        if (!consulta) return res.status(404).json({ mensagem: 'Consulta não encontrada.' });
        res.json(consulta);
    } catch (e) {
        res.status(500).json({ mensagem: 'Erro ao buscar a consulta.' });
    }
});

// POST /consultas
app.post('/consultas', (req, res) => {
    try {
        const { pacienteId, especialidade, medico, data, horario, tipo, convenio, observacoes, criadoPor } = req.body;
        if (!pacienteId || !especialidade || !medico || !data || !horario || !tipo) {
            return res.status(400).json({ mensagem: 'Dados incompletos.' });
        }
        const paciente = lerUsuarios().find(u => u.id === parseInt(pacienteId));
        if (!paciente) return res.status(404).json({ mensagem: 'Paciente não encontrado.' });

        const consultas    = lerConsultas();
        const novaConsulta = {
            id:          gerarId(consultas),
            pacienteId:  paciente.id,
            paciente:    paciente.nome,
            especialidade, medico, data, horario, tipo,
            convenio:    convenio    || 'Particular',
            observacoes: observacoes || '',
            status:      criadoPor === 'recepcionista' ? 'confirmada' : 'aguardando'
        };
        consultas.push(novaConsulta);
        salvarConsultas(consultas);
        res.status(201).json(novaConsulta);
    } catch (e) {
        res.status(500).json({ mensagem: 'Erro ao salvar a consulta.' });
    }
});

// PATCH /consultas/:id/status
app.patch('/consultas/:id/status', (req, res) => {
    try {
        const consultas = lerConsultas();
        const index     = consultas.findIndex(c => c.id === parseInt(req.params.id));
        if (index === -1) return res.status(404).json({ mensagem: 'Consulta não encontrada.' });

        const statusValidos = ['aguardando', 'confirmada', 'cancelada'];
        if (!statusValidos.includes(req.body.status)) {
            return res.status(400).json({ mensagem: 'Status inválido.' });
        }
        consultas[index].status = req.body.status;
        salvarConsultas(consultas);
        res.json(consultas[index]);
    } catch (e) {
        res.status(500).json({ mensagem: 'Erro ao atualizar o status.' });
    }
});

// DELETE /consultas/:id
app.delete('/consultas/:id', (req, res) => {
    try {
        const consultas = lerConsultas();
        const index     = consultas.findIndex(c => c.id === parseInt(req.params.id));
        if (index === -1) return res.status(404).json({ mensagem: 'Consulta não encontrada.' });
        consultas.splice(index, 1);
        salvarConsultas(consultas);
        res.json({ mensagem: 'Consulta removida com sucesso.' });
    } catch (e) {
        res.status(500).json({ mensagem: 'Erro ao remover a consulta.' });
    }
});

// GET /horarios-ocupados
app.get('/horarios-ocupados', (req, res) => {
    try {
        const { medico, data } = req.query;
        if (!medico || !data) return res.status(400).json({ mensagem: 'Médico e data são obrigatórios.' });
        const ocupados = lerConsultas()
            .filter(c => c.medico === medico && c.data === data && c.status !== 'cancelada')
            .map(c => c.horario);
        res.json(ocupados);
    } catch (e) {
        res.status(500).json({ mensagem: 'Erro ao buscar horários ocupados.' });
    }
});

// ── Iniciar servidor ──────────────────────────────────────────────────────────

app.listen(PORT, () => {
    console.log(`Servidor rodando em http://localhost:${PORT}`);
    console.log(`Abra http://localhost:${PORT}/login.html no navegador`);
});
