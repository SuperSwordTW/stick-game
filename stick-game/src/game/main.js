import { Boot } from './scenes/Boot';
import { Preloader } from './scenes/Preloader';
import { MainMenu } from './scenes/MainMenu';
import { Game as MainGame } from './scenes/Game';
import { UI } from './scenes/UI';
import { Crafting } from './scenes/Crafting';
import { ChapterSelect } from './scenes/ChapterSelect';
import { Result } from './scenes/Result';
import { AUTO, Game, Scale } from 'phaser';

const config = {
    type: AUTO,
    width: 960,      // the UI art is drawn for 960x540
    height: 540,
    parent: 'game-container',
    backgroundColor: '#0b0f0a',
    physics: {
        default: 'arcade',
        arcade: { debug: false }
    },
    scale: {
        mode: Scale.FIT,
        autoCenter: Scale.CENTER_BOTH
    },
    scene: [Boot, Preloader, MainMenu, ChapterSelect, MainGame, UI, Crafting, Result]
};

const StartGame = (parent) => new Game({ ...config, parent });

export default StartGame;
