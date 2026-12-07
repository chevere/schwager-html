<?php

/*
 * This file is part of Chevere.
 *
 * (c) Rodolfo Berrios <rodolfo@chevere.org>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

declare(strict_types=1);

namespace Chevere\Tests;

use Chevere\Schwager\DocumentSchema;
use Chevere\Schwager\ServerSchema;
use Chevere\Schwager\Spec;
use Chevere\SchwagerHTML\Html;
use PHPUnit\Framework\TestCase;
use function Chevere\Router\router;

final class HtmlTest extends TestCase
{
    public function testConstruct(): void
    {
        $routes = require __DIR__ . '/../demo/routes.php';
        $router = router($routes);
        $document = new DocumentSchema(
            api: 'schwager',
            name: '🐶 Schwager Petstore',
            version: '1.0.0'
        );
        $demoServer = new ServerSchema(
            url: 'demoServerUrl',
            description: 'This is a sample server Petstore API spec.'
        );
        $otherServer = new ServerSchema(
            url: 'otherServerUrl',
            description: 'This is a another URL.'
        );
        $spec = new Spec($router, $document, $demoServer, $otherServer);
        $html = new Html($spec);
        $this->assertStringEqualsFile(
            __DIR__ . '/../demo/output/schwager.html',
            $html->__toString()
        );
    }

    public function testResponseContextIsEscaped(): void
    {
        $routes = require __DIR__ . '/../demo/routes.php';
        $spec = new Spec(
            router($routes),
            new DocumentSchema(api: 'test', name: 'Test', version: '1.0.0'),
            new ServerSchema(url: '/', description: 'Test server'),
        );
        $html = new Html($spec, [
            'paths' => [
                '/test' => [
                    'name' => '/test',
                    'regex' => '/test',
                    'endpoints' => [
                        'GET' => [
                            'description' => 'Test endpoint',
                            'responses' => [
                                401 => [
                                    [
                                        'context' => 'Middleware secret:<redacted>',
                                    ],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
        ]);
        $string = $html->__toString();
        $this->assertStringContainsString('Middleware secret:&lt;redacted&gt;', $string);
        $this->assertStringNotContainsString('<redacted>', $string);
    }

    public function testNoServers(): void
    {
        $routes = require __DIR__ . '/../demo/routes.php';
        $spec = new Spec(
            router($routes),
            new DocumentSchema(api: 'test', name: 'Test', version: '1.0.0'),
        );
        $string = (new Html($spec))->__toString();
        $this->assertStringNotContainsString('>Servers</h2>', $string);
        $this->assertStringNotContainsString('%servers', $string);
    }

    public function testSpecLink(): void
    {
        $routes = require __DIR__ . '/../demo/routes.php';
        $spec = new Spec(
            router($routes),
            new DocumentSchema(api: 'test', name: 'Test', version: '1.0.0'),
        );
        $string = (new Html($spec, specUrl: 'docs/api.yaml?v="1"'))->__toString();
        $this->assertStringContainsString('class="schwager-spec-link" href="docs/api.yaml?v=&quot;1&quot;"', $string);
        $this->assertStringContainsString('<span>api.yaml</span>', $string);
        $this->assertStringNotContainsString('%spec-link', $string);
    }

    public function testNoSpecLink(): void
    {
        $routes = require __DIR__ . '/../demo/routes.php';
        $spec = new Spec(
            router($routes),
            new DocumentSchema(api: 'test', name: 'Test', version: '1.0.0'),
        );
        $string = (new Html($spec))->__toString();
        $this->assertStringNotContainsString('<a class="schwager-spec-link"', $string);
        $this->assertStringNotContainsString('%spec-link', $string);
    }
}
