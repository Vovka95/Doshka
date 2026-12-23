import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';

import { configurationDiagnostic } from './infrastructure/config/config-error';
import {
    startApplication,
    startRuntime,
} from './infrastructure/config/startup';

void startRuntime(process.env, async (config) => {
    // Defer the provider graph and SDK imports until all startup checks pass.
    const { AppModule } = await import('./app.module.js');
    const app = await NestFactory.create(AppModule.register(config), {
        // Let setup errors reach the cleanup boundary instead of exiting inside Nest.
        abortOnError: false,
    });

    await startApplication(app, config.port, () => {
        if (config.mail.mode === 'capture') app.enableShutdownHooks();
        app.use(cookieParser());
        app.enableCors({ origin: [config.frontend], credentials: true });

        app.setGlobalPrefix('api');

        app.useGlobalPipes(
            new ValidationPipe({
                whitelist: true,
                forbidNonWhitelisted: true,
                transform: true,
            }),
        );

        const swaggerConfig = new DocumentBuilder()
            .setTitle('Doshka API')
            .setDescription(
                'API documentation for the Doshka project management tool',
            )
            .setVersion('1.0.0')
            .addBearerAuth()
            .build();

        const document = SwaggerModule.createDocument(app, swaggerConfig);
        SwaggerModule.setup('api/docs', app, document);
    });
}).catch((error: unknown) => {
    console.error(configurationDiagnostic(error));
    // Cleanup has settled. A failed shutdown may still hold open handles.
    process.exit(1);
});
