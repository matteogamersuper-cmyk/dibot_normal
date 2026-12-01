const fs = require('node:fs/promises');
const path = require('node:path');

const STARTING_BALANCE = 1000;
const LOCK_TIMEOUT_MS = 10000;
const STALE_LOCK_MS = 60000;

const ITEMS = [
    { id: 'badge_collezionista', name: 'Badge da collezionista', price: 250 },
    { id: 'trofeo_leggendario', name: 'Trofeo leggendario', price: 1000 },
];

function createEconomy(dataDirectory) {
    const dataPath = path.join(dataDirectory, 'economy.json');
    const lockPath = `${dataPath}.lock`;

    async function acquireLock() {
        const deadline = Date.now() + LOCK_TIMEOUT_MS;

        while (true) {
            try {
                await fs.mkdir(lockPath);
                return;
            } catch (error) {
                if (error.code !== 'EEXIST') throw error;

                try {
                    const lockStats = await fs.stat(lockPath);
                    if (Date.now() - lockStats.mtimeMs > STALE_LOCK_MS) {
                        await fs.rm(lockPath, { recursive: true, force: true });
                        continue;
                    }
                } catch (statError) {
                    if (statError.code !== 'ENOENT') throw statError;
                    continue;
                }

                if (Date.now() >= deadline) {
                    throw new Error('Timeout durante l’accesso ai dati dell’economia.');
                }
                await new Promise((resolve) => setTimeout(resolve, 50));
            }
        }
    }

    async function readState() {
        try {
            const contents = await fs.readFile(dataPath, 'utf8');
            const state = JSON.parse(contents);
            if (!state || !state.users || typeof state.users !== 'object' || Array.isArray(state.users)) {
                throw new Error('Formato del file dell’economia non valido.');
            }
            return state;
        } catch (error) {
            if (error.code === 'ENOENT') return { users: {} };
            throw error;
        }
    }

    async function writeState(state) {
        const temporaryPath = `${dataPath}.${process.pid}.${Date.now()}.tmp`;
        try {
            await fs.writeFile(temporaryPath, JSON.stringify(state, null, 2), 'utf8');
            await fs.rename(temporaryPath, dataPath);
        } catch (error) {
            await fs.rm(temporaryPath, { force: true });
            throw error;
        }
    }

    function getOrCreateAccount(state, userId) {
        if (!state.users[userId]) {
            state.users[userId] = { balance: STARTING_BALANCE, inventory: {} };
        }

        const account = state.users[userId];
        if (!Number.isSafeInteger(account.balance) || account.balance < 0
            || !account.inventory || typeof account.inventory !== 'object'
            || Array.isArray(account.inventory)) {
            throw new Error(`Dati dell’economia non validi per l’utente ${userId}.`);
        }
        return account;
    }

    async function updateUser(userId, update) {
        await fs.mkdir(dataDirectory, { recursive: true });
        await acquireLock();

        try {
            const state = await readState();
            const account = getOrCreateAccount(state, userId);
            const result = update(account);
            await writeState(state);
            return { result, balance: account.balance, inventory: { ...account.inventory } };
        } finally {
            await fs.rm(lockPath, { recursive: true, force: true });
        }
    }

    return {
        async getBalance(userId) {
            const { balance } = await updateUser(userId, () => undefined);
            return balance;
        },

        async getInventory(userId) {
            const { inventory } = await updateUser(userId, () => undefined);
            return inventory;
        },

        async purchase(userId, itemId, quantity = 1) {
            const item = ITEMS.find((entry) => entry.id === itemId);
            if (!item) throw new Error('Oggetto dello shop non valido.');
            if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
                throw new Error('La quantità deve essere compresa tra 1 e 10.');
            }

            const totalPrice = item.price * quantity;
            const { result, balance, inventory } = await updateUser(userId, (account) => {
                if (account.balance < totalPrice) return false;
                account.balance -= totalPrice;
                account.inventory[item.id] = (account.inventory[item.id] || 0) + quantity;
                return true;
            });

            return {
                success: result,
                item,
                quantity,
                totalPrice,
                balance,
                inventoryCount: inventory[item.id] || 0,
            };
        },
    };
}

const economy = createEconomy(path.join(__dirname, 'data'));

module.exports = { ITEMS, STARTING_BALANCE, createEconomy, economy };
