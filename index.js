
require('dotenv').config();

const {
    Client,
    GatewayIntentBits,
    REST,
    Routes,
    SlashCommandBuilder,
    EmbedBuilder,
} = require('discord.js');

const {
    ClusterClient,
    getInfo
} = require('discord-hybrid-sharding');

const { ITEMS, economy } = require('./economy');

const token = process.env.DISCORD_TOKEN;

if (!token) {
    throw new Error('DISCORD_TOKEN non è definito nel file .env');
}

const commands = [
    {
        data: new SlashCommandBuilder()
            .setName('ping')
            .setDescription('Risponde con Pong!'),
        execute: async (interaction) => interaction.reply('Pong!'),
    },
    {
        data: new SlashCommandBuilder()
            .setName('dashboard')
            .setDescription('Fornisce il link alla dashboard del bot.'),
        execute: async (interaction) => {
            const embed = new EmbedBuilder()
                .setColor(0x0099ff)
                .setTitle('Dashboard del Bot')
                .setDescription('Puoi accedere alla dashboard del bot cliccando sul link qui sotto.')
                .addFields({ name: 'Stato', value: 'In sviluppo' })
                .setTimestamp();

            await interaction.reply({ embeds: [embed] });
        }
    },
    {
        data: new SlashCommandBuilder()
            .setName('chatbot_ai')
            .setDescription('AI Sul Bot Discord'),
        execute: async (interaction) => {
            const embed = new EmbedBuilder()
                .setColor(0x0099ff)
                .setTitle('Chatbot AI')
                .setDescription('Il ChatBot AI è in arrivo: Controlla gli Annunci sul server discord per sapere quando sarà disponibile!')
                .setTimestamp();

            await interaction.reply({ embeds: [embed] });
        }
    },
    {
        data: new SlashCommandBuilder()
            .setName('shop')
            .setDescription('Shop (Soldi Virtuali)'),
        execute: async (interaction) => {
            const embed = new EmbedBuilder()
                .setColor(0x0099ff)
                .setTitle('Shop')
                .setDescription('Oggetti collezionabili virtuali. Usa `/shop_buy` per acquistare.')
                .addFields(ITEMS.map((item) => ({
                    name: `${item.name} — ${item.price} monete`,
                    value: `Codice: \`${item.id}\``,
                    inline: true,
                })))
                .setTimestamp();

            await interaction.reply({ embeds: [embed] });
        }
    },
    {
        data: new SlashCommandBuilder()
            .setName('balance')
            .setDescription('Mostra il tuo saldo di monete virtuali.'),
        execute: async (interaction) => {
            const balance = await economy.getBalance(interaction.user.id);
            await interaction.reply(`Hai **${balance} monete** virtuali.`);
        },
    },
    {
        data: new SlashCommandBuilder()
            .setName('shop_buy')
            .setDescription('Acquista un oggetto virtuale dallo shop.')
            .addStringOption((option) => option
                .setName('oggetto')
                .setDescription('Oggetto da acquistare')
                .setRequired(true)
                .addChoices(...ITEMS.map((item) => ({
                    name: `${item.name} — ${item.price} monete`,
                    value: item.id,
                }))))
            .addIntegerOption((option) => option
                .setName('quantita')
                .setDescription('Quantità da acquistare (da 1 a 10)')
                .setMinValue(1)
                .setMaxValue(10)
                .setRequired(false)),
        execute: async (interaction) => {
            const itemId = interaction.options.getString('oggetto', true);
            const quantity = interaction.options.getInteger('quantita') || 1;
            const purchase = await economy.purchase(interaction.user.id, itemId, quantity);

            if (!purchase.success) {
                await interaction.reply({
                    content: `Saldo insufficiente: servono ${purchase.totalPrice} monete, ne hai ${purchase.balance}.`,
                    ephemeral: true,
                });
                return;
            }

            await interaction.reply(
                `Hai acquistato **${quantity} × ${purchase.item.name}** per ${purchase.totalPrice} monete. `
                + `Oggetti nell’inventario: ${purchase.inventoryCount}. Saldo: ${purchase.balance} monete.`,
            );
        },
    },
    {
        data: new SlashCommandBuilder()
            .setName('inventory')
            .setDescription('Mostra gli oggetti virtuali che possiedi.'),
        execute: async (interaction) => {
            const inventory = await economy.getInventory(interaction.user.id);
            const ownedItems = ITEMS
                .filter((item) => inventory[item.id] > 0)
                .map((item) => `**${item.name}** × ${inventory[item.id]}`);

            await interaction.reply(ownedItems.length
                ? `Il tuo inventario:\n${ownedItems.join('\n')}`
                : 'Il tuo inventario è vuoto. Visita `/shop` per vedere gli oggetti disponibili.');
        },
    },
    {
        data: new SlashCommandBuilder()
            .setName('status')
            .setDescription('Verifica lo stato del bot.'),
            execute: async (interaction) => {
            const embed = new EmbedBuilder()
                .setColor(0x0099ff)
                .setTitle('Stato del Bot')
                .setDescription('Bot: Attivo e funzionante!' + '\nUptime:' + ' ' + Math.floor(interaction.client.uptime / 1000) + ' secondi')
                .setTimestamp();

            await interaction.reply({ embeds: [embed] });
            }
    }
];

// Informazioni sugli shard assegnati al processo
const shardInfo = getInfo();

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds
    ],
    shards: shardInfo.SHARD_LIST,
    shardCount: shardInfo.TOTAL_SHARDS
});

// Inizializzazione Hybrid Sharding
client.cluster = new ClusterClient(client);

const rest = new REST({ version: '10' }).setToken(token);

async function registerCommands(applicationId) {
    const applicationCommandsRoute = Routes.applicationCommands(applicationId);
    const existingCommands = await rest.get(applicationCommandsRoute);

    for (const command of commands) {
        const commandData = command.data.toJSON();

        const existingCommand = existingCommands.find(
            (registeredCommand) => (
                registeredCommand.name === commandData.name
                && registeredCommand.type === commandData.type
            ),
        );

        if (existingCommand) {
            await rest.patch(
                Routes.applicationCommand(applicationId, existingCommand.id),
                { body: commandData },
            );
        } else {
            await rest.post(applicationCommandsRoute, {
                body: commandData,
            });
        }
    }
}

// Quando il client è pronto
client.once('clientReady', async () => {
    console.log(`Accesso come: ${client.user.tag}!`);

    console.log(`Cluster ID: ${client.cluster.id}`);
    console.log(`Cluster Count: ${client.cluster.count}`);
    console.log(`Shard List: ${client.cluster.shardList}`);

    // Registra i comandi una sola volta
    if (client.cluster.id === 0) {
        try {
            await registerCommands(client.user.id);
            console.log('Comandi slash registrati globalmente.');
        } catch (error) {
            console.error(
                'Registrazione dei comandi fallita:',
                error.message
            );
        }
    }

    // Comunica al manager che il cluster è pronto
    client.cluster.triggerReady();
});

// Gestione interazioni
client.on('interactionCreate', async (interaction) => {
    if (!interaction.isChatInputCommand()) return;

    const command = commands.find(
        (item) => item.data.name === interaction.commandName
    );

    if (command) {
        try {
            await command.execute(interaction);
        } catch (error) {
            console.error('Errore comando:', error);

            if (interaction.replied || interaction.deferred) {
                await interaction.followUp({
                    content: 'Si è verificato un errore!',
                    ephemeral: true
                }).catch(() => {});
            } else {
                await interaction.reply({
                    content: 'Si è verificato un errore!',
                    ephemeral: true
                }).catch(() => {});
            }
        }
    }
});

// Login
client.login(token).catch((error) => {
    console.error('Avvio del bot fallito:', error);
    process.exitCode = 1;
});

module.exports = { registerCommands };
