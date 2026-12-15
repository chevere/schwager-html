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
use Chevere\Schwager\SecuritySchemeSchema;
use Chevere\Schwager\ServerSchema;
use Chevere\Schwager\Spec;
use Chevere\SchwagerHTML\Html;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Yaml\Yaml;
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

    public function testCustomArray(): void
    {
        $routes = require __DIR__ . '/../demo/routes.php';
        $spec = new Spec(
            router($routes),
            new DocumentSchema(api: 'test', name: 'Test', version: '1.0.0'),
        );
        $deep = 'leaf';
        for ($i = 0; $i < 25; $i++) {
            $deep = [
                'node' => $deep,
            ];
        }
        $string = (new Html($spec, [
            'paths' => [
                '/pets/{id}/{tag}' => [
                    'name' => '/pets/{id}/{tag}',
                    'regex' => '~^/pets/(\d+)/([^/]+)$~',
                    'variables' => [
                        'id' => [
                            'type' => 'integer',
                            'regex' => '\d+',
                            'description' => 'Pet id',
                        ],
                        'tag' => [
                            'description' => 'Pet tag',
                        ],
                    ],
                    'endpoints' => [
                        'POST' => [
                            'description' => 'Test endpoint',
                            'request' => [
                                'headers' => ['Content-Type: application/json', 'X-Trace: 1'],
                                'query' => [
                                    'page' => 'int',
                                ],
                                'body' => $deep,
                                'files' => [
                                    'avatar' => 'file',
                                ],
                            ],
                            'responses' => [
                                200 => [
                                    [
                                        'context' => 'First context',
                                    ],
                                    [
                                        'context' => 'Second context',
                                    ],
                                ],
                            ],
                        ],
                    ],
                ],
            ],
        ]))->__toString();
        $this->assertStringContainsString(
            '<dt class="col-sm-2" title="Type">Type</dt>' . "\n" . '<dd class="col-sm-10">integer</dd>',
            $string
        );
        $this->assertStringContainsString('>{id}</span>', $string);
        $this->assertStringContainsString('>{tag}</span>', $string);
        $this->assertStringContainsString('<dd class="col-sm-10">Pet tag</dd>', $string);
        $this->assertStringNotContainsString('<code></code>', $string);
        $this->assertStringContainsString(
            '<dd class="col-sm-10">Content-Type: application/json<br>X-Trace: 1</dd>',
            $string
        );
        $this->assertStringContainsString('<code class="language-yaml">page: int' . "\n", $string);
        $this->assertStringContainsString(
            '<code class="language-yaml">' . Yaml::dump($deep, 20, 2) . '</code>',
            $string
        );
        $this->assertStringContainsString('<code class="language-yaml">avatar: file' . "\n", $string);
        $this->assertGreaterThan(
            strpos($string, 'title="Body"'),
            strpos($string, 'title="Files"'),
        );
        $this->assertStringContainsString('<dd class="col-sm-10">First context</dd>', $string);
        $this->assertStringContainsString('<dd class="col-sm-10">Second context</dd>', $string);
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

    public function testSpecLinkWithoutBasename(): void
    {
        $routes = require __DIR__ . '/../demo/routes.php';
        $spec = new Spec(
            router($routes),
            new DocumentSchema(api: 'test', name: 'Test', version: '1.0.0'),
        );
        $string = (new Html($spec, specUrl: 'https://example.com/'))->__toString();
        $this->assertStringContainsString('<span>https://example.com/</span>', $string);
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

    public function testAuthorization(): void
    {
        $routes = require __DIR__ . '/../demo/routes.php';
        $spec = new Spec(
            router($routes),
            new DocumentSchema(api: 'test', name: 'Test', version: '1.0.0'),
        );
        $spec = $spec
            ->withSecurityScheme('apiKey', new SecuritySchemeSchema(
                type: 'apiKey',
                description: 'Sent as <key>. See https://example.com/docs?a=1&b=2#key.',
                name: 'X-API-Key',
                in: 'header',
            ))
            ->withSecurityScheme('oauth', new SecuritySchemeSchema(
                type: 'oauth2',
                description: 'See https://a.example/one and https://b.example/two',
                flows: [
                    'clientCredentials' => [
                        'tokenUrl' => 'https://example.com/token',
                        'scopes' => [],
                    ],
                ],
            ));
        $string = (new Html($spec))->__toString();
        $this->assertStringContainsString(
            '<dt class="col-sm-2" title="Type">Type</dt>' . "\n" . '<dd class="col-sm-10"><code>apiKey</code></dd>',
            $string
        );
        $this->assertStringContainsString(
            '<dd class="col-sm-10"><pre><code class="language-yaml">clientCredentials:' . "\n"
                . '  tokenUrl: &apos;https://example.com/token&apos;' . "\n"
                . '  scopes: {  }' . "\n"
                . '</code></pre></dd>',
            $string
        );
        $this->assertStringContainsString(
            '<dd class="col-sm-10">See <a href="https://a.example/one">https://a.example/one</a>'
                . ' and <a href="https://b.example/two">https://b.example/two</a></dd>',
            $string
        );
        $this->assertStringContainsString('>Authorization</h2>', $string);
        $this->assertStringNotContainsString('h5 mt-1 mb-2', $string);
        $this->assertStringContainsString('<dd class="col-sm-10"><code>X-API-Key</code></dd>', $string);
        $this->assertStringContainsString('<dd class="col-sm-10"><code>header</code></dd>', $string);
        $this->assertStringContainsString(
            '<dd class="col-sm-10">Sent as &lt;key&gt;. See <a href="https://example.com/docs?a=1&amp;b=2#key">https://example.com/docs?a=1&amp;b=2#key</a>.</dd>',
            $string
        );
        $this->assertStringContainsString('tokenUrl: &apos;https://example.com/token&apos;', $string);
        $this->assertStringNotContainsString('<dt class="col-sm-2" title="Scheme">', $string);
        $this->assertStringNotContainsString('%authorization', $string);
        $this->assertStringNotContainsString('%fields', $string);
    }

    public function testNoAuthorization(): void
    {
        $routes = require __DIR__ . '/../demo/routes.php';
        $spec = new Spec(
            router($routes),
            new DocumentSchema(api: 'test', name: 'Test', version: '1.0.0'),
        );
        $string = (new Html($spec))->__toString();
        $this->assertStringNotContainsString('>Authorization</h2>', $string);
        $this->assertStringNotContainsString('%authorization', $string);
    }
}
