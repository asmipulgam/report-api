import app from './app';
import { appSettings } from './config';
import { log } from './utils/logger';

app.listen(appSettings.serverPort, () => {
    log.info(`Server up on :${appSettings.serverPort}`, {
        env: process.env.NODE_ENV || 'development',
    });
});
