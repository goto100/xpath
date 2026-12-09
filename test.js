const { allChildEls } = require('func-xml');
const xpath = require('./xpath.js');
const dom = require('@xmldom/xmldom').DOMParser;
const { strict: assert } = require('assert');

var xhtmlNs = 'http://www.w3.org/1999/xhtml';

const parser = new dom();

const parseXml = (xml, mimeType = 'text/xml') => parser.parseFromString(xml, mimeType);

describe('xpath', () => {
    describe('api', () => {
        it('should contain the correct methods', () => {
            assert.ok(xpath.evaluate, 'evaluate api ok.');
            assert.ok(xpath.select, 'select api ok.');
            assert.ok(xpath.parse, 'parse api ok.');
        });

        it('should support .evaluate()', () => {
            var xml = '<book><title>Harry Potter</title></book>';
            var doc = parseXml(xml);
            var nodes = xpath.evaluate('//title', doc, null, xpath.XPathResult.ANY_TYPE, null).nodes;

            assert.strictEqual('title', nodes[0].localName);
            assert.strictEqual('Harry Potter', nodes[0].firstChild.data);
            assert.strictEqual('<title>Harry Potter</title>', nodes[0].toString());
        });

        it('should support .select()', () => {
            var xml = '<?book title="Harry Potter"?><?series title="Harry Potter"?><?series books="7"?><book><!-- This is a great book --><title>Harry Potter</title></book>';
            var doc = parseXml(xml);
            var nodes = xpath.select('//title', doc);
            assert.strictEqual('title', nodes[0].localName);
            assert.strictEqual('Harry Potter', nodes[0].firstChild.data);
            assert.strictEqual('<title>Harry Potter</title>', nodes[0].toString());

            var nodes2 = xpath.select('//node()', doc);
            assert.strictEqual(7, nodes2.length);

            var pis = xpath.select("/processing-instruction('series')", doc);
            assert.strictEqual(2, pis.length);
            assert.strictEqual('books="7"', pis[1].data);
        });
    });

    describe('parsing', () => {
        it('should detect unterminated string literals', () => {
            function testUnterminated(path) {
                assert.throws(function () {
                    xpath.evaluate('"hello');
                }, function (err) {
                    return err.message.indexOf('Unterminated') !== -1;
                });
            }

            testUnterminated('"Hello');
            testUnterminated("'Hello");
            testUnterminated('self::text() = "\""');
            testUnterminated('"\""');
        });
    });

    describe('.select()', () => {
        it('should return null, not undefined, when no node is selected', () => {
            const doc = parseXml('<r><a/></r>');
            const [a] = xpath.select('/r/a', doc);

            assert.strictEqual(xpath.select1('/r/nothing', doc), null);
            assert.strictEqual(xpath.select('/r/nothing', doc, true), null);
            assert.strictEqual(xpath.selectWithResolver('/r/nothing', doc, null, true), null);
            assert.strictEqual(xpath.useNamespaces({ x: 'urn:x' })('/r/x:nothing', doc, true), null);
            assert.strictEqual(xpath.parse('/r/nothing').select1({ node: doc }), null);

            // a match, and scalar results, are unchanged
            assert.strictEqual(xpath.select1('/r/a', doc), a);
            assert.strictEqual(xpath.parse('/r/a').select1({ node: doc }), a);
            assert.strictEqual(xpath.select1('count(/r/nothing)', doc), 0);
            assert.strictEqual(xpath.select('string(/r/nothing)', doc, true), '');
        });

        it('should return null from iterateNext() and snapshotItem() when there is no node, as the DOM does', () => {
            const doc = parseXml('<r><a/></r>');
            const [a] = xpath.select('/r/a', doc);

            const iterator = xpath.evaluate('/r/a', doc, null, xpath.XPathResult.ORDERED_NODE_ITERATOR_TYPE, null);
            assert.strictEqual(iterator.iterateNext(), a);
            assert.strictEqual(iterator.iterateNext(), null);
            assert.strictEqual(iterator.iterateNext(), null);

            const snapshot = xpath.evaluate('/r/a', doc, null, xpath.XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
            assert.strictEqual(snapshot.snapshotItem(0), a);
            assert.strictEqual(snapshot.snapshotItem(1), null);
            assert.strictEqual(snapshot.snapshotItem(-1), null);

            // the type checks still apply
            assert.throws(() => snapshot.iterateNext());
            assert.throws(() => iterator.snapshotItem(0));
        });

        it('should select single nodes', () => {
            var xml = '<book><title>Harry Potter</title></book>';
            var doc = parseXml(xml);

            assert.strictEqual('title', xpath.select('//title[1]', doc)[0].localName);
        });

        it('should select text nodes', () => {
            var xml = '<book><title>Harry</title><title>Potter</title></book>';
            var doc = parseXml(xml);

            assert.deepEqual('book', xpath.select('local-name(/book)', doc));
            assert.deepEqual('Harry,Potter', xpath.select('//title/text()', doc).toString());
        });

        it('should select number values', () => {
            var xml = '<book><title>Harry</title><title>Potter</title></book>';
            var doc = parseXml(xml);

            assert.deepEqual(2, xpath.select('count(//title)', doc));
        });

        it('should select with namespaces', () => {
            var xml = '<book><title xmlns="myns">Harry Potter</title></book>';
            var doc = parseXml(xml);

            var nodes = xpath.select('//*[local-name(.)="title" and namespace-uri(.)="myns"]', doc);
            assert.strictEqual('title', nodes[0].localName);
            assert.strictEqual('myns', nodes[0].namespaceURI);

            var nodes2 = xpath.select('/*/title', doc);

            assert.strictEqual(0, nodes2.length);
        });

        it('should select with namespaces, using a resolver', () => {
            var xml = '<book xmlns:testns="http://example.com/test" xmlns:otherns="http://example.com/other"><otherns:title>Narnia</otherns:title><testns:title>Harry Potter</testns:title><testns:field testns:type="author">JKR</testns:field></book>';
            var doc = parseXml(xml);

            var resolver = {
                mappings: {
                    'testns': 'http://example.com/test'
                },
                lookupNamespaceURI: function (prefix) {
                    return this.mappings[prefix];
                }
            };

            var nodes = xpath.selectWithResolver('//testns:title/text()', doc, resolver);
            assert.strictEqual('Harry Potter', nodes[0].nodeValue);

            assert.strictEqual('JKR', xpath.selectWithResolver('//testns:field[@testns:type="author"]/text()', doc, resolver)[0].nodeValue);

            var nodes2 = xpath.selectWithResolver('/*/testns:*', doc, resolver);

            assert.strictEqual(2, nodes2.length);
        });

        it('should select from xml with a default namespace, using a resolver', () => {
            var xml = '<book xmlns="http://example.com/test"><title>Harry Potter</title><field type="author">JKR</field></book>';
            var doc = parseXml(xml);

            var resolver = {
                mappings: {
                    'testns': 'http://example.com/test'
                },
                lookupNamespaceURI: function (prefix) {
                    return this.mappings[prefix];
                }
            }

            var nodes = xpath.selectWithResolver('//testns:title/text()', doc, resolver);
            assert.strictEqual('Harry Potter', xpath.selectWithResolver('//testns:title/text()', doc, resolver)[0].nodeValue);
            assert.strictEqual('JKR', xpath.selectWithResolver('//testns:field[@type="author"]/text()', doc, resolver)[0].nodeValue);
        });

        it('should select with namespaces, prefixes different in xml and xpath, using a resolver', () => {
            var xml = '<book xmlns:testns="http://example.com/test"><testns:title>Harry Potter</testns:title><testns:field testns:type="author">JKR</testns:field></book>';
            var doc = parseXml(xml);

            var resolver = {
                mappings: {
                    'ns': 'http://example.com/test'
                },
                lookupNamespaceURI: function (prefix) {
                    return this.mappings[prefix];
                }
            }

            var nodes = xpath.selectWithResolver('//ns:title/text()', doc, resolver);
            assert.strictEqual('Harry Potter', nodes[0].nodeValue);

            assert.strictEqual('JKR', xpath.selectWithResolver('//ns:field[@ns:type="author"]/text()', doc, resolver)[0].nodeValue);
        });

        it('should select with namespaces, using namespace mappings', () => {
            var xml = '<book xmlns:testns="http://example.com/test"><testns:title>Harry Potter</testns:title><testns:field testns:type="author">JKR</testns:field></book>';
            var doc = parseXml(xml);
            var select = xpath.useNamespaces({ 'testns': 'http://example.com/test' });

            assert.strictEqual('Harry Potter', select('//testns:title/text()', doc)[0].nodeValue);
            assert.strictEqual('JKR', select('//testns:field[@testns:type="author"]/text()', doc)[0].nodeValue);
        });

        it('should select attributes', () => {
            var xml = '<author name="J. K. Rowling"></author>';
            var doc = parseXml(xml);

            var author = xpath.select1('/author/@name', doc).value;
            assert.strictEqual('J. K. Rowling', author);
        });
    });

    describe('selection', () => {
        it('should select with multiple predicates', () => {
            var xml = '<characters><character name="Snape" sex="M" age="50" /><character name="McGonnagal" sex="F" age="65" /><character name="Harry" sex="M" age="14" /></characters>';
            var doc = parseXml(xml);

            var characters = xpath.select('/*/character[@sex = "M"][@age > 40]/@name', doc);

            assert.strictEqual(1, characters.length);
            assert.strictEqual('Snape', characters[0].textContent);
        });

        // https://github.com/goto100/xpath/issues/37
        it('should select multiple attributes', () => {
            var xml = '<authors><author name="J. K. Rowling" /><author name="Saeed Akl" /></authors>';
            var doc = parseXml(xml);

            var authors = xpath.select('/authors/author/@name', doc);
            assert.strictEqual(2, authors.length);
            assert.strictEqual('J. K. Rowling', authors[0].value);

            // https://github.com/goto100/xpath/issues/41
            doc = parseXml('<chapters><chapter v="1"/><chapter v="2"/><chapter v="3"/></chapters>');
            var nodes = xpath.select("/chapters/chapter/@v", doc);
            var values = nodes.map(function (n) { return n.value; });

            assert.strictEqual(3, values.length);
            assert.strictEqual("1", values[0]);
            assert.strictEqual("2", values[1]);
            assert.strictEqual("3", values[2]);
        });

        it('should compare string values of numbers with numbers', () => {
            assert.ok(xpath.select1('"000" = 0'), '000');
            assert.ok(xpath.select1('"45.0" = 45'), '45');
        });

        it('should correctly compare strings with booleans', () => {
            // string should downcast to boolean
            assert.strictEqual(false, xpath.select1('"false" = false()'), '"false" = false()');
            assert.strictEqual(true, xpath.select1('"a" = true()'), '"a" = true()');
            assert.strictEqual(true, xpath.select1('"" = false()'), '"" = false()');
        });

        it('should evaluate local-name() and name() on processing instructions', () => {
            var xml = '<?book-record added="2015-01-16" author="J.K. Rowling" ?><book>Harry Potter</book>';
            var doc = parseXml(xml);
            var expectedName = 'book-record';
            var localName = xpath.select('local-name(/processing-instruction())', doc);
            var name = xpath.select('name(/processing-instruction())', doc);

            assert.deepEqual(expectedName, localName, 'local-name() - "' + expectedName + '" !== "' + localName + '"');
            assert.deepEqual(expectedName, name, 'name() - "' + expectedName + '" !== "' + name + '"');
        });

        it('should support substring-after()', () => {
            var xml = '<classmate>Hermione</classmate>';
            var doc = parseXml(xml);

            var part = xpath.select('substring-after(/classmate, "Her")', doc);
            assert.deepEqual('mione', part);
        });

        it('should support preceding:: on document fragments', () => {
            var doc = parseXml('<n />'),
                df = doc.createDocumentFragment(),
                root = doc.createElement('book');

            df.appendChild(root);

            for (var i = 0; i < 10; i += 1) {
                root.appendChild(doc.createElement('chapter'));
            }

            var chapter = xpath.select1("book/chapter[5]", df);

            assert.ok(chapter, 'chapter');

            assert.strictEqual(xpath.select("count(preceding::chapter)", chapter), 4);
        });

        it('should exclude descendants from following::', () => {
            const names = (expr, xml) => xpath.select(expr, parseXml(xml)).map(n => n.nodeName + (n.nodeValue ? ':' + n.nodeValue : ''));

            assert.deepEqual(names('/r/t/following::node()', '<r><t>x</t><u/></r>'), ['u']);
            assert.deepEqual(names('/r/t/following::*', '<r><t><y/></t><u/></r>'), ['u']);
            assert.deepEqual(names('/r/following::*', '<r><t/><u/></r>'), []);

            const xml = '<r><a><t q="1"><k/></t><b/></a><c><d/></c><t/><e/></r>';
            assert.deepEqual(names('/r/a/t/following::*', xml), ['b', 'c', 'd', 't', 'e']);
            assert.deepEqual(names('/r/a/t/@q/following::*', xml), ['k', 'b', 'c', 'd', 't', 'e']);
            assert.strictEqual(xpath.select('count(//*/following::*)', parseXml(xml)), 5);
        });

        it('should exclude ancestors from preceding::', () => {
            const names = (expr, xml) => xpath.select(expr, parseXml(xml)).map(n => n.nodeName + (n.nodeValue ? ':' + n.nodeValue : ''));

            assert.deepEqual(names('/r/a/t/preceding::*', '<r><a><t/><b/></a><c><d/></c><t/><e/></r>'), []);
            assert.deepEqual(names('/r/t/preceding::node()', '<r><t>x</t><u/></r>'), []);

            const xml = '<r><a><t q="1"><k/></t><b/></a><c><d/></c><t/><e/></r>';
            assert.deepEqual(names('/r/c/d/preceding::*', xml), ['a', 't', 'k', 'b']);
            assert.deepEqual(names('/r/e/preceding::*', xml), ['a', 't', 'k', 'b', 'c', 'd', 't']);
            assert.deepEqual(names('/r/c/d/preceding::*[1]', xml), ['b']);
            assert.deepEqual(names('/r/c/@x/preceding::*', '<r><a><b/></a><c x="1"><d/></c></r>'), ['a', 'b']);
        });

        it('should exclude ancestors from preceding:: within a virtual root', () => {
            const doc = parseXml('<r><a><b/></a><v><c/><w><t/></w></v></r>');
            const [v] = xpath.select('/r/v', doc);
            const [t] = xpath.select('//t', doc);
            const evaluate = (expr, virtualRoot) => {
                const context = new xpath.XPathContext();
                context.expressionContextNode = t;
                context.virtualRoot = virtualRoot;
                return new xpath.XPathParser().parse(expr).evaluate(context).toArray().map(n => n.nodeName);
            };

            // The walk starts at the virtual root, below some of the context node's ancestors.
            assert.deepEqual(evaluate('preceding::*', v), ['c']);
            assert.deepEqual(evaluate('preceding::*', undefined), ['a', 'b', 'c']);
        });

        it('should limit following:: from an attribute of the virtual root to its descendants', () => {
            const evaluate = (xml, virtualRootPath) => {
                const doc = parseXml(xml);
                const [virtualRoot] = xpath.select(virtualRootPath, doc);
                const context = new xpath.XPathContext();
                context.expressionContextNode = virtualRoot.getAttributeNode('a');
                context.virtualRoot = virtualRoot;
                return new xpath.XPathParser().parse('following::*').evaluate(context).toArray().map(n => n.nodeName);
            };

            assert.deepEqual(evaluate('<r><v a="1"><c><d/></c><e/></v><z/></r>', '/r/v'), ['c', 'd', 'e']);
            assert.deepEqual(evaluate('<r><v a="1"/><z/></r>', '/r/v'), []);
        });

        it('should exclude every ancestor from preceding:: in a deeply nested document', () => {
            // Built with the DOM API: parsing this depth from text needs a larger stack.
            const doc = parseXml('<r><before/></r>');
            let node = doc.documentElement;
            for (let i = 0; i < 5000; i += 1) {
                node = node.appendChild(doc.createElement('e'));
            }
            const leaf = node.appendChild(doc.createElement('leaf'));

            assert.deepEqual(xpath.select('preceding::*', leaf).map(n => n.nodeName), ['before']);
            assert.strictEqual(xpath.select('count(ancestor::*)', leaf), 5001);
        });

        it('should allow getting sorted and unsorted arrays from nodesets', () => {
            const doc = parseXml('<book><character>Harry</character><character>Ron</character><character>Hermione</character></book>');
            const path = xpath.parse("/*/*[3] | /*/*[2] | /*/*[1]");
            const nset = path.evaluateNodeSet({ node: doc });
            const sorted = nset.toArray();
            const unsorted = nset.toUnsortedArray();

            assert.strictEqual(sorted.length, 3);
            assert.strictEqual(unsorted.length, 3);

            assert.strictEqual(sorted[0].textContent, 'Harry');
            assert.strictEqual(sorted[1].textContent, 'Ron');
            assert.strictEqual(sorted[2].textContent, 'Hermione');

            assert.notEqual(sorted[0], unsorted[0], "first nodeset element equal");
        });

        it('should compare nodesets to nodesets (=)', () => {
            var xml = '<school><houses>' +
                '<house name="Gryffindor"><student>Harry</student><student>Hermione</student></house>' +
                '<house name="Slytherin"><student>Draco</student><student>Crabbe</student></house>' +
                '<house name="Ravenclaw"><student>Luna</student><student>Cho</student></house>' +
                '</houses>' +
                '<honorStudents><student>Hermione</student><student>Luna</student></honorStudents></school>';

            var doc = parseXml(xml);
            var houses = xpath.parse('/school/houses/house[student = /school/honorStudents/student]').select({ node: doc });

            assert.strictEqual(houses.length, 2);

            var houseNames = houses.map(function (node) { return node.getAttribute('name'); }).sort();

            assert.strictEqual(houseNames[0], 'Gryffindor');
            assert.strictEqual(houseNames[1], 'Ravenclaw');
        });

        it('should compare nodesets to nodesets (>=)', () => {
            var xml = '<school><houses>' +
                '<house name="Gryffindor"><student level="5">Harry</student><student level="9">Hermione</student></house>' +
                '<house name="Slytherin"><student level="1">Goyle</student><student level="1">Crabbe</student></house>' +
                '<house name="Ravenclaw"><student level="4">Luna</student><student level="3">Cho</student></house>' +
                '</houses>' +
                '<courses><course minLevel="9">DADA</course><course minLevel="4">Charms</course></courses>' +
                '</school>';

            var doc = parseXml(xml);
            var houses = xpath.parse('/school/houses/house[student/@level >= /school/courses/course/@minLevel]').select({ node: doc });

            assert.strictEqual(houses.length, 2);

            var houseNames = houses.map(function (node) { return node.getAttribute('name'); }).sort();

            assert.strictEqual(houseNames[0], 'Gryffindor');
            assert.strictEqual(houseNames[1], 'Ravenclaw');
        });

        it('should support various inequality expressions on nodesets', () => {
            var xml = "<books><book num='1' title='PS' /><book num='2' title='CoS' /><book num='3' title='PoA' /><book num='4' title='GoF' /><book num='5' title='OotP' /><book num='6' title='HBP' /><book num='7' title='DH' /></books>";
            var doc = parseXml(xml);

            var options = { node: doc, variables: { theNumber: 3, theString: '3', theBoolean: true } };

            var numberPaths = [
                '/books/book[$theNumber <= @num]',
                '/books/book[$theNumber < @num]',
                '/books/book[$theNumber >= @num]',
                '/books/book[$theNumber > @num]'
            ];

            var stringPaths = [
                '/books/book[$theString <= @num]',
                '/books/book[$theString < @num]',
                '/books/book[$theString >= @num]',
                '/books/book[$theString > @num]'
            ];

            var booleanPaths = [
                '/books/book[$theBoolean <= @num]',
                '/books/book[$theBoolean < @num]',
                '/books/book[$theBoolean >= @num]',
                '/books/book[$theBoolean > @num]'
            ];

            var lhsPaths = [
                '/books/book[@num <= $theNumber]',
                '/books/book[@num < $theNumber]'
            ];

            function countNodes(paths) {
                return paths
                    .map(xpath.parse)
                    .map(function (path) { return path.select(options) })
                    .map(function (arr) { return arr.length; });
            }

            assert.deepEqual(countNodes(numberPaths), [5, 4, 3, 2], 'numbers');
            assert.deepEqual(countNodes(stringPaths), [5, 4, 3, 2], 'strings');
            assert.deepEqual(countNodes(booleanPaths), [7, 6, 1, 0], 'numbers');
            assert.deepEqual(countNodes(lhsPaths), [3, 2], 'lhs');
        });

        it('should correctly evaluate context position', () => {
            var doc = parseXml(`<books>
            <book>
                <chapter>The boy who lived</chapter>
                <chapter>The vanishing glass</chapter>
            </book>
            <book>
                <chapter>The worst birthday</chapter>
                <chapter>Dobby's warning</chapter>
                <chapter>The burrow</chapter>
            </book>
        </books>`);

            var chapters = xpath.parse('/books/book/chapter[2]').select({ node: doc });

            assert.strictEqual(2, chapters.length);
            assert.strictEqual('The vanishing glass', chapters[0].textContent);
            assert.strictEqual("Dobby's warning", chapters[1].textContent);

            var lastChapters = xpath.parse('/books/book/chapter[last()]').select({ node: doc });

            assert.strictEqual(2, lastChapters.length);
            assert.strictEqual('The vanishing glass', lastChapters[0].textContent);
            assert.strictEqual("The burrow", lastChapters[1].textContent);

            var secondChapter = xpath.parse('(/books/book/chapter)[2]').select({ node: doc });

            assert.strictEqual(1, secondChapter.length);
            assert.strictEqual('The vanishing glass', chapters[0].textContent);

            var lastChapter = xpath.parse('(/books/book/chapter)[last()]').select({ node: doc });

            assert.strictEqual(1, lastChapter.length);
            assert.strictEqual("The burrow", lastChapter[0].textContent);

            // #135 - issues with context position
            const blockQuotes = parseXml(`<html>
            <body>
              <div>
                <blockquote type="cite" class="blockquote">
                  <div id="1234">
                    <span style="font-family: 'Times New Roman', serif; font-size: 16px; line-height: normal;">
                      This is a test!
                    </span>
                  </div>
                </blockquote>
              </div>
              <div><br/></div>
              <blockquote style="margin-Top: 0px; margin-Bottom: 0px; margin-Left: 0.5em">
                <blockquote type="cite" class="front-blockquote" style="margin-top: 0px;">
                  <blockquote type="cite" class="front-blockquote" style="margin-top: 0px;">
                    <blockquote type="cite" class="front-blockquote" style="margin-top: 0px;">
                      <blockquote type="cite" class="front-blockquote" style="margin-top: 0px;">
                        <blockquote type="cite" class="front-blockquote" style="margin-top: 0px;">
                          <blockquote type="cite" class="front-blockquote" style="margin-top: 0px;">
                            <blockquote type="cite" class="front-blockquote" style="margin-top: 0px;">
                              <blockquote type="cite" class="front-blockquote" style="margin-top: 0px;">
                                <blockquote type="cite" class="front-blockquote" style="margin-top: 0px;">
                                  <blockquote>
                                    <span style="font-family: 'Times New Roman', serif; font-size: 16px; line-height: normal;">
                                      This is also a test!
                                    </span>
                                  </blockquote>
                                </blockquote>
                              </blockquote>
                            </blockquote>
                          </blockquote>
                        </blockquote>
                      </blockquote>
                    </blockquote>
                  </blockquote>
                </blockquote>
              </blockquote>
            </body>
          </html>`);

            const x = xpath
                .parse(`(.//*[local-name(.)='blockquote'])[not(@class="gmail_quote") and not(ancestor::*[local-name() = 'blockquote'])][last()]`)
                .select({ node: blockQuotes });

            assert.strictEqual(1, x.length);

            assert.strictEqual('This is also a test!', x[0].textContent.trim());
        });

        it('should select and sort namespace nodes properly', () => {
            // #83 

            const doc = parseXml('<book xmlns:b="http://book.com" xmlns="default-book" xmlns:a="http://author.com" xmlns:p="http://publisher"/>');

            const namespaces = xpath.parse('/*/namespace::*').select({ node: doc });

            assert.strictEqual(5, namespaces.length);

            assert.equal('http://www.w3.org/XML/1998/namespace', namespaces[0].nodeValue);
            assert.equal('xml', namespaces[0].localName);

            assert.equal('http://book.com', namespaces[1].nodeValue);
            assert.equal('b', namespaces[1].localName);

            assert.equal('default-book', namespaces[2].nodeValue);
            assert.equal('', namespaces[2].localName);

            assert.equal('http://author.com', namespaces[3].nodeValue);
            assert.equal('a', namespaces[3].localName);

            assert.equal('http://publisher', namespaces[4].nodeValue);
            assert.equal('p', namespaces[4].localName);
        });

        it('should not return namespace declarations on the attribute axis', () => {
            // XPath 1.0 5.3: there are no attribute nodes for attributes that declare
            // namespaces. They are namespace nodes instead (5.4).
            const doc = parseXml('<p:book xmlns:p="http://book.com" xmlns="http://default.com" p:id="1" title="Harry Potter" xml:lang="en"><p:chapter xmlns:c="http://chapter.com"/></p:book>');
            const names = (expr) => xpath.parse(expr).select({ node: doc }).map(n => n.nodeName);
            const count = (expr) => xpath.parse(expr).evaluateNumber({ node: doc });

            assert.deepEqual(names('/*/@*'), ['p:id', 'title', 'xml:lang']);
            assert.deepEqual(names('/*/attribute::node()'), ['p:id', 'title', 'xml:lang']);
            assert.deepEqual(names('//@*'), ['p:id', 'title', 'xml:lang']);
            assert.strictEqual(count('count(/*/@*)'), 3);
            assert.strictEqual(count('count(/*/*/@*)'), 0);
            assert.strictEqual(xpath.parse('string(/*/@*)').evaluateString({ node: doc }), '1');
            assert.strictEqual(xpath.parse('name(/*/@*)').evaluateString({ node: doc }), 'p:id');

            // No attribute is named xmlns. The default node resolver binds the xmlns
            // prefix, so @xmlns:p and @xmlns:* resolve, and match nothing.
            assert.deepEqual(names("/*/@*[name()='xmlns']"), []);
            assert.deepEqual(names('/*/@xmlns:p'), []);
            assert.deepEqual(names('/*/@xmlns:*'), []);
            assert.deepEqual(names('/*/@p:id'), ['p:id']);

            assert.deepEqual(
                xpath.parse('/*/namespace::*').select({ node: doc }).map(n => n.localName + '=' + n.nodeValue),
                ['xml=http://www.w3.org/XML/1998/namespace', 'p=http://book.com', '=http://default.com']
            );
        });

        it('should allow using node positions', () => {
            const doc = parseXml(`<books>
                <book>
                    <chapter>Chapter 1</chapter>
                    <chapter>Chapter 2</chapter>
                    <chapter>Chapter 3</chapter>
                    <chapter>Chapter 4</chapter>
                </book>
                <book>
                    <chapter>１章</chapter>
                    <chapter>２章</chapter>
                    <chapter>３章</chapter>
                    <chapter>４章</chapter>
                </book>
            </books>`)

            assert.equal(
                xpath.parse('/*/book/chapter[1]').evaluateString({ node: doc }),
                'Chapter 1',
            );

            assert.equal(
                xpath.parse('/*/book/chapter[2]').evaluateString({ node: doc }),
                'Chapter 2',
            );

            assert.equal(
                xpath.parse('/*/book/chapter[3]').evaluateString({ node: doc }),
                'Chapter 3',
            );

            assert.equal(
                xpath.parse('/*/book[2]/chapter[1]').evaluateString({ node: doc }),
                '１章',
            );

            assert.equal(
                xpath.parse('/*/book/chapter[5]').evaluateString({ node: doc }),
                '',
            );

            assert.equal(
                xpath.parse('(/*/book/chapter)[5]').evaluateString({ node: doc }),
                '１章',
            );

            const pos1Nodes = xpath.parse('/*/book/chapter[1]').select({ node: doc });

            assert.equal(pos1Nodes.length, 2);

            assert.equal(pos1Nodes[0].textContent, 'Chapter 1');
            assert.equal(pos1Nodes[1].textContent, '１章');

            const first3Nodes = xpath.parse('/*/book/chapter[position() <= 3]').select({ node: doc });

            assert.equal(first3Nodes.length, 6);

            assert.equal(first3Nodes[5].textContent, '３章');
        });

        it('should respect reverse axes', () => {
            const doc = parseXml(`<book>
                <chapter>Chapter 1</chapter>
                <chapter>Chapter 2</chapter>
                <chapter>Chapter 3</chapter>
                <chapter>Chapter 4</chapter>
            </book>`)

            assert.equal(
                xpath.parse('/*/chapter[last()]/preceding-sibling::*[1]').evaluateString({ node: doc }),
                'Chapter 3',
            );

            assert.equal(
                xpath.parse('/*/chapter[last()]/preceding-sibling::*[2]').evaluateString({ node: doc }),
                'Chapter 2',
            );

            assert.equal(
                xpath.parse('/*/chapter[last()]/preceding-sibling::*[3]').evaluateString({ node: doc }),
                'Chapter 1',
            );

            assert.equal(
                xpath.parse('/*/chapter[last()]/preceding-sibling::*[4]').evaluateString({ node: doc }),
                '',
            );

            assert.equal(
                xpath.parse('/*/chapter[last()]/preceding-sibling::*[last()]').evaluateString({ node: doc }),
                'Chapter 1',
            );

            assert.equal(
                xpath.parse('/*/chapter[last()]/preceding::chapter[last()]').evaluateString({ node: doc }),
                'Chapter 1',
            );

            assert.equal(
                xpath.parse('/*/chapter[last()]/preceding::*[position() = 1]').evaluateString({ node: doc }),
                'Chapter 3',
            );

            assert.equal(
                xpath.parse('/*/chapter[last()]/preceding::*[. != "Chapter 3"][1]').evaluateString({ node: doc }),
                'Chapter 2',
            );
        });
    });

    describe('string()', () => {
        it('should work with no arguments', () => {
            var doc = parseXml('<book>Harry Potter</book>');

            var rootElement = xpath.select1('/book', doc);
            assert.ok(rootElement, 'rootElement is null');

            assert.strictEqual('Harry Potter', xpath.select1('string()', doc));
        });

        it('should work on document fragments', () => {
            var doc = parseXml('<n />');
            var docFragment = doc.createDocumentFragment();

            var el = doc.createElement("book");
            docFragment.appendChild(el);

            var testValue = "Harry Potter";

            el.appendChild(doc.createTextNode(testValue));

            assert.strictEqual(testValue, xpath.select1("string()", docFragment));
        });

        it('should work correctly on boolean values', () => {
            assert.strictEqual('string', typeof xpath.select1('string(true())'));
            assert.strictEqual('string', typeof xpath.select1('string(false())'));
            assert.strictEqual('string', typeof xpath.select1('string(1 = 2)'));
            assert.ok(xpath.select1('"true" = string(true())'), '"true" = string(true())');
        });

        it('should work correctly on numbers', () => {
            assert.strictEqual('string', typeof xpath.select1('string(45)'));
            assert.ok(xpath.select1('"45" = string(45)'), '"45" = string(45)');
        });
    });

    describe('type conversion', () => {
        it('should convert strings to numbers correctly', () => {
            assert.strictEqual(45.2, xpath.select1('number("45.200")'));
            assert.strictEqual(55.0, xpath.select1('number("000055")'));
            assert.strictEqual(65.0, xpath.select1('number("  65  ")'));

            assert.strictEqual(true, xpath.select1('"" != 0'), '"" != 0');
            assert.strictEqual(false, xpath.select1('"" = 0'), '"" = 0');
            assert.strictEqual(false, xpath.select1('0 = ""'), '0 = ""');
            assert.strictEqual(false, xpath.select1('0 = "   "'), '0 = "   "');

            assert.ok(Number.isNaN(xpath.select('number("")')), 'number("")');
            assert.ok(Number.isNaN(xpath.select('number("45.8g")')), 'number("45.8g")');
            assert.ok(Number.isNaN(xpath.select('number("2e9")')), 'number("2e9")');
            assert.ok(Number.isNaN(xpath.select('number("+33")')), 'number("+33")');
        });

        it('should convert node-sets to numbers using XPath number syntax', () => {
            var doc = parseXml('<r><hex>0x10</hex><exp>1e3</exp><empty/><inf>Infinity</inf><ok> 42.5 </ok></r>');

            assert.strictEqual(42.5, xpath.select1('number(/r/ok)', doc));
            assert.strictEqual(43.5, xpath.select1('/r/ok + 1', doc));

            // JS Number() would give 16, 1000, 0 and Infinity here
            assert.ok(Number.isNaN(xpath.select1('number(/r/hex)', doc)), 'number(/r/hex)');
            assert.ok(Number.isNaN(xpath.select1('number(/r/exp)', doc)), 'number(/r/exp)');
            assert.ok(Number.isNaN(xpath.select1('number(/r/empty)', doc)), 'number(/r/empty)');
            assert.ok(Number.isNaN(xpath.select1('number(/r/inf)', doc)), 'number(/r/inf)');
            assert.ok(Number.isNaN(xpath.select1('/r/hex + 0', doc)), '/r/hex + 0');
        });

        it('should accept a trailing decimal point in numbers (XPath 1.0 3.7)', () => {
            var doc = parseXml('<r><n>42.</n><m>-1.</m></r>');

            assert.strictEqual(xpath.select('number("42.")'), 42);
            assert.strictEqual(xpath.select('number("-1.")'), -1);
            assert.strictEqual(xpath.select1('number(/r/n)', doc), 42);
            assert.strictEqual(xpath.select1('/r/n + 1', doc), 43);
            assert.strictEqual(xpath.select1('sum(/r/n)', doc), 42);
            assert.strictEqual(xpath.select1('number(/r/m)', doc), -1);
            assert.ok(Number.isNaN(xpath.select('number(".")')), 'number(".")');
            assert.ok(Number.isNaN(xpath.select('number("-.")')), 'number("-.")');
        });

        it('should reject a long invalid numeric string in linear time', () => {
            // Regression guard for O(n^2) backtracking in numberFormat: before the
            // fix this blocked for seconds and would exceed the test timeout.
            var longInvalid = new Array(100001).join('1') + 'x';
            assert.ok(Number.isNaN(xpath.select('number("' + longInvalid + '")')), 'long invalid number is NaN');
        });

        it('should accept number literals with a trailing decimal point (XPath 1.0 3.7)', () => {
            const doc = parseXml('<r><a>1</a><a>2</a></r>');

            assert.strictEqual(xpath.select('42.'), 42);
            assert.strictEqual(xpath.select('-42.'), -42);
            assert.strictEqual(xpath.select('42. + 1'), 43);
            assert.strictEqual(xpath.select('(42.)'), 42);
            assert.strictEqual(xpath.select('1. div 2.'), 0.5);
            assert.strictEqual(xpath.select('1.=1'), true);
            assert.deepEqual(xpath.select('//a[1.]', doc).map(n => n.textContent), ['1']);
            assert.deepEqual(xpath.select('//a[position()=2.]', doc).map(n => n.textContent), ['2']);

            // unchanged
            assert.strictEqual(xpath.select('42.5'), 42.5);
            assert.strictEqual(xpath.select('.5'), 0.5);
            assert.strictEqual(xpath.select('42'), 42);

            // a second decimal point, or a dot after whitespace, is still an error
            for (const expr of ['42..', '42.5.', '42 . 5', '42.e1']) {
                assert.throws(() => xpath.select(expr, doc), /XPath parse error/, expr);
            }
        });

        it('should only accept XPath whitespace around a number when converting a string (XPath 1.0 3.7, 4.4)', () => {
            // XPath whitespace is space, tab, CR and LF; JS \s also matches these others
            const others = { 'no-break space': ' ', 'em space': ' ', 'form feed': '\f', 'vertical tab': '\v' };

            assert.strictEqual(xpath.select('number(" \t\r\n5\n")'), 5);
            assert.strictEqual(xpath.select('number("5 ")'), 5);
            for (const [name, ch] of Object.entries(others)) {
                assert.ok(Number.isNaN(xpath.select('number("' + ch + '5")')), 'leading ' + name);
                assert.ok(Number.isNaN(xpath.select('number("5' + ch + '")')), 'trailing ' + name);

                const doc = parseXml('<r><x>' + ch + '5</x></r>');
                assert.ok(Number.isNaN(xpath.select1('number(/r/x)', doc)), 'node with ' + name);
                assert.ok(Number.isNaN(xpath.select1('sum(/r/x)', doc)), 'sum() with ' + name);
            }

            const xmlSpace = parseXml('<r><x> \t\n5\n</x></r>');
            assert.strictEqual(xpath.select1('number(/r/x)', xmlSpace), 5);
            assert.strictEqual(xpath.select1('sum(/r/x)', xmlSpace), 5);
        });

        it('should convert numbers to strings correctly', () => {
            assert.strictEqual('0.0000000000000000000000005250000000000001', xpath.parse('0.525 div 1000000 div 1000000 div 1000000 div 1000000').evaluateString());
            assert.strictEqual('525000000000000000000000', xpath.parse('0.525 * 1000000 * 1000000 * 1000000 * 1000000').evaluateString());
        });

        it('should provide correct string value for cdata sections', () => {
            const xml = "<people><person><![CDATA[Harry Potter]]></person><person>Ron <![CDATA[Weasley]]></person></people>";
            const doc = parseXml(xml);

            const person1 = xpath.parse("/people/person").evaluateString({ node: doc });
            const person2 = xpath.parse("/people/person/text()").evaluateString({ node: doc });
            const person3 = xpath.select("string(/people/person/text())", doc);
            const person4 = xpath.parse("/people/person[2]").evaluateString({ node: doc });

            assert.strictEqual(person1, 'Harry Potter');
            assert.strictEqual(person2, 'Harry Potter');
            assert.strictEqual(person3, 'Harry Potter');
            assert.strictEqual(person4, 'Ron Weasley');
        });

        it('should convert various node types to string values', () => {
            var xml = "<book xmlns:hp='http://harry'><!-- This describes the Harry Potter Book --><?author name='J.K. Rowling' ?><title lang='en'><![CDATA[Harry Potter & the Philosopher's Stone]]></title><character>Harry Potter</character></book>",
                doc = parseXml(xml),
                allText = xpath.parse('.').evaluateString({ node: doc }),
                ns = xpath.parse('*/namespace::*[name() = "hp"]').evaluateString({ node: doc }),
                title = xpath.parse('*/title').evaluateString({ node: doc }),
                child = xpath.parse('*/*').evaluateString({ node: doc }),
                titleLang = xpath.parse('*/*/@lang').evaluateString({ node: doc }),
                pi = xpath.parse('*/processing-instruction()').evaluateString({ node: doc }),
                comment = xpath.parse('*/comment()').evaluateString({ node: doc });

            assert.strictEqual(allText, "Harry Potter & the Philosopher's StoneHarry Potter");
            assert.strictEqual(ns, 'http://harry');
            assert.strictEqual(title, "Harry Potter & the Philosopher's Stone");
            assert.strictEqual(child, "Harry Potter & the Philosopher's Stone");
            assert.strictEqual(titleLang, 'en');
            assert.strictEqual(pi.trim(), "name='J.K. Rowling'");
            assert.strictEqual(comment, ' This describes the Harry Potter Book ');
        });

        it('should convert booleans to numbers correctly', () => {
            var num = xpath.parse('"a" = "b"').evaluateNumber();

            assert.strictEqual(num, 0);

            var str = xpath.select('substring("expelliarmus", 1, "a" = "a")');

            assert.strictEqual(str, 'e');
        });

        it('should get string values from namespace nodes', () => {
            const doc = parseXml('<book xmlns:author="http://author" xmlns="https://book" />');

            assert.equal(
                xpath.parse('string(/*/namespace::author)').evaluateString({ node: doc }),
                'http://author'
            );
            assert.equal(
                xpath.parse('name(/*/namespace::author)').evaluateString({ node: doc }),
                'author'
            );
            assert.equal(
                xpath.parse('local-name(/*/namespace::author)').evaluateString({ node: doc }),
                'author'
            );
            assert.equal(
                xpath.parse('namespace-uri(/*/namespace::author)').evaluateString({ node: doc }),
                ''
            );

            assert.equal(
                xpath.parse('string(/*/namespace::*[not(local-name())])').evaluateString({ node: doc }),
                'https://book'
            );
            assert.equal(
                xpath.parse('name(/*/namespace::*[not(local-name())])').evaluateString({ node: doc }),
                ''
            );
            assert.equal(
                xpath.parse('local-name(/*/namespace::*[not(local-name())])').evaluateString({ node: doc }),
                ''
            );
            assert.equal(
                xpath.parse('namespace-uri(/*/namespace::*[not(local-name())])').evaluateString({ node: doc }),
                ''
            );
        });
    });

    describe('parsed expressions', () => {
        it('should work with no options', () => {
            var parsed = xpath.parse('5 + 7');

            assert.strictEqual(typeof parsed, "object", "parse() should return an object");
            assert.strictEqual(typeof parsed.evaluate, "function", "parsed.evaluate should be a function");
            assert.strictEqual(typeof parsed.evaluateNumber, "function", "parsed.evaluateNumber should be a function");

            assert.strictEqual(parsed.evaluateNumber(), 12);

            // evaluating twice should yield the same result
            assert.strictEqual(parsed.evaluateNumber(), 12);
        });

        it('should support select1()', () => {
            var xml = '<book><title>Harry Potter</title></book>';
            var doc = parseXml(xml);
            var parsed = xpath.parse('/*/title');

            assert.strictEqual(typeof parsed, 'object', 'parse() should return an object');

            assert.strictEqual(typeof parsed.select1, 'function', 'parsed.select1 should be a function');

            var single = parsed.select1({ node: doc });

            assert.strictEqual('title', single.localName);
            assert.strictEqual('Harry Potter', single.firstChild.data);
            assert.strictEqual('<title>Harry Potter</title>', single.toString());
        });

        it('should default context position and size to 1', () => {
            var doc = parseXml('<book />');

            assert.strictEqual(xpath.parse('position()').evaluateNumber(), 1);
            assert.strictEqual(xpath.parse('last()').evaluateNumber(), 1);
            assert.strictEqual(xpath.parse('position()').evaluateNumber({ node: doc }), 1);
            assert.strictEqual(xpath.parse('last()').evaluateNumber({ node: doc }), 1);
        });

        it('should support context position and size', () => {
            var doc = parseXml('<book><chapter>One</chapter><chapter>Two</chapter><chapter>Three</chapter></book>');
            var chapters = xpath.select('/book/chapter', doc);
            var options = function (i) {
                return { node: chapters[i], position: i + 1, size: chapters.length };
            };

            assert.strictEqual(xpath.parse('position()').evaluateNumber(options(1)), 2);
            assert.strictEqual(xpath.parse('last()').evaluateNumber(options(1)), 3);
            assert.strictEqual(xpath.parse('position() = last()').evaluateBoolean(options(1)), false);
            assert.strictEqual(xpath.parse('position() = last()').evaluateBoolean(options(2)), true);
            assert.strictEqual(xpath.parse('concat(., ":", position(), "/", last())').evaluateString(options(2)), 'Three:3/3');
        });

        it('should not apply context position and size inside predicates or steps', () => {
            var doc = parseXml('<book><chapter>One</chapter><chapter>Two</chapter><chapter>Three</chapter></book>');
            var options = { node: doc.documentElement, position: 3, size: 5 };

            assert.strictEqual(xpath.parse('chapter[1]').select1(options).textContent, 'One');
            assert.strictEqual(xpath.parse('chapter[last()]').select1(options).textContent, 'Three');
            assert.strictEqual(xpath.parse('count(chapter[position() < 3])').evaluateNumber(options), 2);
            assert.strictEqual(xpath.parse('(chapter)[position() = 2]').select1(options).textContent, 'Two');
            assert.strictEqual(xpath.parse('position()').evaluateNumber(options), 3);
        });

        it('should support select()', () => {
            var xml = '<book><title>Harry Potter</title></book>';
            var doc = parseXml(xml);
            var parsed = xpath.parse('/*/title');

            assert.strictEqual(typeof parsed, 'object', 'parse() should return an object');

            assert.strictEqual(typeof parsed.select, 'function', 'parsed.select should be a function');

            var nodes = parsed.select({ node: doc });

            assert.ok(nodes, 'parsed.select() should return a value');
            assert.strictEqual(1, nodes.length);
            assert.strictEqual('title', nodes[0].localName);
            assert.strictEqual('Harry Potter', nodes[0].firstChild.data);
            assert.strictEqual('<title>Harry Potter</title>', nodes[0].toString());
        });

        it('should support .evaluateString() and .evaluateNumber()', () => {
            var xml = '<book><title>Harry Potter</title><numVolumes>7</numVolumes></book>';
            var doc = parseXml(xml);
            var parsed = xpath.parse('/*/numVolumes');

            assert.strictEqual(typeof parsed, 'object', 'parse() should return an object');

            assert.strictEqual(typeof parsed.evaluateString, 'function', 'parsed.evaluateString should be a function');
            assert.strictEqual('7', parsed.evaluateString({ node: doc }));

            assert.strictEqual(typeof parsed.evaluateBoolean, 'function', 'parsed.evaluateBoolean should be a function');
            assert.strictEqual(true, parsed.evaluateBoolean({ node: doc }));

            assert.strictEqual(typeof parsed.evaluateNumber, 'function', 'parsed.evaluateNumber should be a function');
            assert.strictEqual(7, parsed.evaluateNumber({ node: doc }));
        });

        it('should support .evaluateBoolean()', () => {
            var xml = '<book><title>Harry Potter</title></book>';
            var doc = parseXml(xml);
            var context = { node: doc };

            function evaluate(path) {
                return xpath.parse(path).evaluateBoolean(context);
            }

            assert.strictEqual(false, evaluate('/*/myrtle'), 'boolean value of empty node set should be false');

            assert.strictEqual(true, evaluate('not(/*/myrtle)'), 'not() of empty nodeset should be true');

            assert.strictEqual(true, evaluate('/*/title'), 'boolean value of non-empty nodeset should be true');

            assert.strictEqual(true, evaluate('/*/title = "Harry Potter"'), 'title equals Harry Potter');

            assert.strictEqual(false, evaluate('/*/title != "Harry Potter"'), 'title != Harry Potter should be false');

            assert.strictEqual(false, evaluate('/*/title = "Percy Jackson"'), 'title should not equal Percy Jackson');
        });

        it('should support namespaces', () => {
            var xml = '<characters xmlns:ps="http://philosophers-stone.com" xmlns:cs="http://chamber-secrets.com">' +
                '<ps:character>Quirrell</ps:character><ps:character>Fluffy</ps:character>' +
                '<cs:character>Myrtle</cs:character><cs:character>Tom Riddle</cs:character>' +
                '</characters>';
            var doc = parseXml(xml);

            var expr = xpath.parse('/characters/c:character');
            var countExpr = xpath.parse('count(/characters/c:character)');
            var csns = 'http://chamber-secrets.com';

            function resolve(prefix) {
                if (prefix === 'c') {
                    return csns;
                }
            }

            function testContext(context, description) {
                try {
                    var value = expr.evaluateString(context);
                    var count = countExpr.evaluateNumber(context);

                    assert.strictEqual('Myrtle', value, description + ' - string value - ' + value);
                    assert.strictEqual(2, count, description + ' map - count - ' + count);
                } catch (e) {
                    e.message = description + ': ' + (e.message || '');
                    throw e;
                }
            }

            testContext({
                node: doc,
                namespaces: {
                    c: csns
                }
            }, 'Namespace map');

            testContext({
                node: doc,
                namespaces: resolve
            }, 'Namespace function');

            testContext({
                node: doc,
                namespaces: {
                    getNamespace: resolve
                }
            }, 'Namespace object');
        });

        it('should support custom functions', () => {
            var xml = '<book><title>Harry Potter</title></book>';
            var doc = parseXml(xml);

            var parsed = xpath.parse('concat(double(/*/title), " is cool")');

            function doubleString(context, value) {
                assert.strictEqual(2, arguments.length);
                var str = value.stringValue();
                return str + str;
            }

            function functions(name, namespace) {
                if (name === 'double') {
                    return doubleString;
                }
                return null;
            }

            function testContext(context, description) {
                try {
                    var actual = parsed.evaluateString(context);
                    var expected = 'Harry PotterHarry Potter is cool';
                    assert.strictEqual(expected, actual, description + ' - ' + expected + ' != ' + actual);
                } catch (e) {
                    e.message = description + ": " + (e.message || '');
                    throw e;
                }
            }

            testContext({
                node: doc,
                functions: functions
            }, 'Functions function');

            testContext({
                node: doc,
                functions: {
                    getFunction: functions
                }
            }, 'Functions object');

            testContext({
                node: doc,
                functions: {
                    double: doubleString
                }
            }, 'Functions map');
        });

        it('should support custom functions in namespaces', () => {
            var xml = '<book><title>Harry Potter</title><friend>Ron</friend><friend>Hermione</friend><friend>Neville</friend></book>';
            var doc = parseXml(xml);

            var parsed = xpath.parse('concat(hp:double(/*/title), " is 2 cool ", hp:square(2), " school")');
            var hpns = 'http://harry-potter.com';

            var namespaces = {
                hp: hpns
            };

            var context = {
                node: doc,
                namespaces: {
                    hp: hpns
                },
                functions: function (name, namespace) {
                    if (namespace === hpns) {
                        switch (name) {
                            case "double":
                                return function (context, value) {
                                    assert.strictEqual(2, arguments.length);
                                    var str = value.stringValue();
                                    return str + str;
                                };
                            case "square":
                                return function (context, value) {
                                    var num = value.numberValue();
                                    return num * num;
                                };

                            case "xor":
                                return function (context, l, r) {
                                    assert.strictEqual(3, arguments.length);
                                    var lbool = l.booleanValue();
                                    var rbool = r.booleanValue();
                                    return (lbool || rbool) && !(lbool && rbool);
                                };

                            case "second":
                                return function (context, nodes) {
                                    var nodesArr = nodes.toArray();
                                    var second = nodesArr[1];
                                    return second ? [second] : [];
                                };
                        }
                    }
                    return null;
                }
            };

            assert.strictEqual('Harry PotterHarry Potter is 2 cool 4 school', parsed.evaluateString(context));

            assert.strictEqual(false, xpath.parse('hp:xor(false(), false())').evaluateBoolean(context));
            assert.strictEqual(true, xpath.parse('hp:xor(false(), true())').evaluateBoolean(context));
            assert.strictEqual(true, xpath.parse('hp:xor(true(), false())').evaluateBoolean(context));
            assert.strictEqual(false, xpath.parse('hp:xor(true(), true())').evaluateBoolean(context));

            assert.strictEqual('Hermione', xpath.parse('hp:second(/*/friend)').evaluateString(context));
            assert.strictEqual(1, xpath.parse('count(hp:second(/*/friend))').evaluateNumber(context));
            assert.strictEqual(0, xpath.parse('count(hp:second(/*/friendz))').evaluateNumber(context));
        });

        it('should support xpath variables', () => {
            var xml = '<book><title>Harry Potter</title><volumes>7</volumes></book>';
            var doc = parseXml(xml);

            var variables = {
                title: 'Harry Potter',
                notTitle: 'Percy Jackson',
                houses: 4
            };

            function variableFunction(name) {
                return variables[name];
            }

            function testContext(context, description) {
                try {
                    assert.strictEqual(true, xpath.parse('$title = /*/title').evaluateBoolean(context));
                    assert.strictEqual(false, xpath.parse('$notTitle = /*/title').evaluateBoolean(context));
                    assert.strictEqual(11, xpath.parse('$houses + /*/volumes').evaluateNumber(context));
                } catch (e) {
                    e.message = description + ": " + (e.message || '');
                    throw e;
                }
            }

            testContext({
                node: doc,
                variables: variableFunction
            }, 'Variables function');

            testContext({
                node: doc,
                variables: {
                    getVariable: variableFunction
                }
            }, 'Variables object');

            testContext({
                node: doc,
                variables: variables
            }, 'Variables map');

        });

        it('should support variables with namespaces', () => {
            var xml = '<book><title>Harry Potter</title><volumes>7</volumes></book>';
            var doc = parseXml(xml);
            var hpns = 'http://harry-potter.com';

            var context = {
                node: doc,
                namespaces: {
                    hp: hpns
                },
                variables: function (name, namespace) {
                    if (namespace === hpns) {
                        switch (name) {
                            case 'title': return 'Harry Potter';
                            case 'houses': return 4;
                            case 'false': return false;
                            case 'falseStr': return 'false';
                        }
                    } else if (namespace === '') {
                        switch (name) {
                            case 'title': return 'World';
                        }
                    }

                    return null;
                }
            };

            assert.strictEqual(true, xpath.parse('$hp:title = /*/title').evaluateBoolean(context));
            assert.strictEqual(false, xpath.parse('$title = /*/title').evaluateBoolean(context));
            assert.strictEqual('World', xpath.parse('$title').evaluateString(context));
            assert.strictEqual(false, xpath.parse('$hp:false').evaluateBoolean(context));
            assert.notEqual(false, xpath.parse('$hp:falseStr').evaluateBoolean(context));
            assert.throws(function () {
                xpath.parse('$hp:hello').evaluateString(context);
            }, function (err) {
                return err.message === 'Undeclared variable: $hp:hello';
            });
        });

        it('should support .toString()', () => {
            var parser = new xpath.XPathParser();

            var simpleStep = parser.parse('my:book');

            assert.strictEqual(simpleStep.toString(), 'child::my:book');

            var precedingSib = parser.parse('preceding-sibling::my:chapter');

            assert.strictEqual(precedingSib.toString(), 'preceding-sibling::my:chapter');

            var withPredicates = parser.parse('book[number > 3][contains(title, "and the")]');

            assert.strictEqual(withPredicates.toString(), "child::book[(child::number > 3)][contains(child::title, 'and the')]");

            var parenthesisWithPredicate = parser.parse('(/books/book/chapter)[7]');

            assert.strictEqual(parenthesisWithPredicate.toString(), '(/child::books/child::book/child::chapter)[7]');

            var charactersOver20 = parser.parse('heroes[age > 20] | villains[age > 20]');

            assert.strictEqual(charactersOver20.toString(), 'child::heroes[(child::age > 20)] | child::villains[(child::age > 20)]');
        });
    });

    describe('html-mode support', () => {
        it('should allow null namespaces for nodes with no prefix', () => {
            var markup = `<html>
                            <head></head>
                            <body>
                                <p>Hi Ron!</p>
                                <my:p xmlns:my="http://www.example.com/my">Hi Draco!</p>
                                <p>Hi Hermione!</p>
                            </body>
                        </html>`;

            var docHtml = parseXml(markup, 'text/html');

            var noPrefixPath = xpath.parse('/html/body/p[2]');

            var greetings1 = noPrefixPath.select({ node: docHtml, allowAnyNamespaceForNoPrefix: false });

            assert.strictEqual(0, greetings1.length);

            var allowAnyNamespaceOptions = { node: docHtml, allowAnyNamespaceForNoPrefix: true };

            // if allowAnyNamespaceForNoPrefix specified, allow using prefix-less node tests to match nodes with no prefix
            var greetings2 = noPrefixPath.select(allowAnyNamespaceOptions);

            assert.strictEqual(1, greetings2.length);
            assert.strictEqual('Hi Hermione!', greetings2[0].textContent);

            var allGreetings = xpath.parse('/html/body/p').select(allowAnyNamespaceOptions);

            assert.strictEqual(2, allGreetings.length);

            var nsm = { html: xhtmlNs, other: 'http://www.example.com/other' };

            var prefixPath = xpath.parse('/html:html/body/html:p');
            var optionsWithNamespaces = { node: docHtml, allowAnyNamespaceForNoPrefix: true, namespaces: nsm };

            // if the path uses prefixes, they have to match
            var greetings3 = prefixPath.select(optionsWithNamespaces);

            assert.strictEqual(2, greetings3.length);

            var badPrefixPath = xpath.parse('/html:html/other:body/html:p');

            var greetings4 = badPrefixPath.select(optionsWithNamespaces);

            assert.strictEqual(0, greetings4.length);
        });

        it('should support the isHtml option', () => {
            var markup = '<html><head></head><body><p>Hi Ron!</p><my:p xmlns:my="http://www.example.com/my">Hi Draco!</p><p>Hi Hermione!</p></body></html>';
            var docHtml = parseXml(markup, 'text/html');

            var ns = { h: xhtmlNs };

            // allow matching on unprefixed nodes
            var greetings1 = xpath.parse('/html/body/p').select({ node: docHtml, isHtml: true });

            assert.strictEqual(2, greetings1.length);

            // allow case insensitive match
            var greetings2 = xpath.parse('/h:html/h:bOdY/h:p').select({ node: docHtml, namespaces: ns, isHtml: true });

            assert.strictEqual(2, greetings2.length);

            // non-html mode: allow select if case and namespaces match
            var greetings3 = xpath.parse('/h:html/h:body/h:p').select({ node: docHtml, namespaces: ns });

            assert.strictEqual(2, greetings3.length);

            // non-html mode: require namespaces
            var greetings4 = xpath.parse('/html/body/p').select({ node: docHtml, namespaces: ns });

            assert.strictEqual(0, greetings4.length);

            // non-html mode: require case to match
            var greetings5 = xpath.parse('/h:html/h:bOdY/h:p').select({ node: docHtml, namespaces: ns });

            assert.strictEqual(0, greetings5.length);
        });
    });

    describe('functions', () => {
        it('should provide a meaningful error for invalid functions', () => {
            var path = xpath.parse('invalidFunc()');

            assert.throws(function () {
                path.evaluateString();
            }, function (err) {
                return err.message.indexOf('invalidFunc') !== -1;
            });

            var path2 = xpath.parse('funcs:invalidFunc()');

            assert.throws(function () {
                path2.evaluateString({
                    namespaces: {
                        funcs: 'myfunctions'
                    }
                });
            }, function (err) {
                return err.message.indexOf('invalidFunc') !== -1;
            });
        });

        // https://github.com/goto100/xpath/issues/32
        it('should support the contains() function on attributes', () => {
            var doc = parseXml("<books><book title='Harry Potter and the Philosopher\"s Stone' /><book title='Harry Potter and the Chamber of Secrets' /></books>"),
                andTheBooks = xpath.select("/books/book[contains(@title, ' ')]", doc),
                secretBooks = xpath.select("/books/book[contains(@title, 'Secrets')]", doc);

            assert.strictEqual(andTheBooks.length, 2);
            assert.strictEqual(secretBooks.length, 1);
        });

        it('should follow XPath 1.0 semantics in substring()', () => {
            var sub = function (args) { return xpath.select('substring(' + args + ')'); };

            // Examples taken directly from the XPath 1.0 spec, section 4.2. In XPath,
            // 0 div 0 is NaN, 1 div 0 is Infinity and -1 div 0 is -Infinity.
            assert.strictEqual(sub('"12345", 2, 3'), '234');
            assert.strictEqual(sub('"12345", 2'), '2345');
            assert.strictEqual(sub('"12345", 1.5, 2.6'), '234');
            assert.strictEqual(sub('"12345", 0, 3'), '12');
            assert.strictEqual(sub('"12345", 0 div 0, 3'), '');
            assert.strictEqual(sub('"12345", 1, 0 div 0'), '');
            assert.strictEqual(sub('"12345", -42, 1 div 0'), '12345');
            assert.strictEqual(sub('"12345", -1 div 0, 1 div 0'), '');

            // a negative length or NaN start must not be reinterpreted by JS substring()
            assert.strictEqual(sub('"12345", 3, -1'), '');
            assert.strictEqual(sub('"12345", 4, -2'), '');
            assert.strictEqual(sub('"12345", 0 div 0'), '');
        });

        it('should support lang() on any node type, inheriting and ignoring case', () => {
            var doc = parseXml('<d xml:lang="EN-us"><p a="1">text<!--c--></p><q xml:lang="fr"/></d>');

            // inherited from the nearest ancestor with xml:lang
            assert.strictEqual(xpath.select('//p[lang("en")]', doc).length, 1);
            assert.strictEqual(xpath.select('//q[lang("en")]', doc).length, 0);
            // the nearest xml:lang wins: q's own "fr", not d's "EN-us"
            assert.strictEqual(xpath.select('//q[lang("fr")]', doc).length, 1);
            assert.strictEqual(xpath.select('//p[lang("fr")]', doc).length, 0);
            // compared case-insensitively, with sub-language matching
            assert.strictEqual(xpath.select('//p[lang("en-US")]', doc).length, 1);
            assert.strictEqual(xpath.select('//p[lang("us")]', doc).length, 0);
            // non-element context nodes use their element's language instead of throwing
            assert.strictEqual(xpath.select('//text()[lang("en")]', doc).length, 1);
            assert.strictEqual(xpath.select('//comment()[lang("en")]', doc).length, 1);
            assert.strictEqual(xpath.select('//@a[lang("en")]', doc).length, 1);
        });

        it('should support id() with strings and node-sets', () => {
            var doc = parseXml('<r><e id="a"/><e id="b"/><ref>b</ref><ref>a</ref></r>');

            assert.strictEqual(xpath.select('id("a b")', doc).length, 2);
            // a node-set argument uses each node's string-value, not its serialization
            assert.strictEqual(xpath.select('id(/r/ref)', doc).length, 2);
            // surrounding whitespace must not turn into a lookup of the empty ID
            assert.strictEqual(xpath.select('id(" a ")', doc).length, 1);
            assert.strictEqual(xpath.select('id("")', doc).length, 0);
        });

        it('should select each existing ID once with id()', () => {
            var doc = parseXml('<r><e id="a"/><e id="b"/><e id="c"/><ref>b a</ref><ref>a</ref><ref>zzz</ref></r>');
            var ids = function (expr) { return xpath.select(expr, doc).map(function (n) { return n.getAttribute('id'); }); };

            // several IDs in a single string or node: all of them are selected
            assert.deepEqual(ids('id("a b")'), ['a', 'b']);
            assert.deepEqual(ids('id(/r/ref[1])'), ['a', 'b']);
            // an ID that appears more than once is selected only once
            assert.deepEqual(ids('id("a a")'), ['a']);
            assert.deepEqual(ids('id("a b a")'), ['a', 'b']);
            assert.deepEqual(ids('id(/r/ref)'), ['a', 'b']);
            // an ID with no matching element selects nothing for that ID
            assert.deepEqual(ids('id("zzz")'), []);
            assert.deepEqual(ids('id("a zzz b")'), ['a', 'b']);
            assert.deepEqual(ids('id(/r/ref[3])'), []);
        });

        it('should support builtin functions', () => {
            var translated = xpath.parse('translate("hello", "lhho", "yHb")').evaluateString();

            assert.strictEqual('Heyy', translated);

            var characters = parseXml(`<characters>
            <character>Harry</character>
            <character>Ron</character>
            <character>Hermione</character>
        </characters>`);

            var firstTwo = xpath.parse('/characters/character[position() <= 2]').select({ node: characters });

            assert.strictEqual(2, firstTwo.length);
            assert.strictEqual('Harry', firstTwo[0].textContent);
            assert.strictEqual('Ron', firstTwo[1].textContent);

            const last = xpath.parse('/characters/character[last()]').select({ node: characters });

            assert.strictEqual(1, last.length);
            assert.strictEqual('Hermione', last[0].textContent);

            const lastPrefiltered = xpath.parse('/characters/character[. != "Hermione"][last()]').select({ node: characters });

            assert.strictEqual(1, lastPrefiltered.length);
            assert.strictEqual('Ron', lastPrefiltered[0].textContent);

            const lastStrict = xpath.parse('/characters/character[last() = 3]').select({ node: characters, });

            assert.equal(3, lastStrict.length);

            const lastStrictMiss = xpath.parse('/characters/character[last() = 2]').select({ node: characters, });

            assert.equal(0, lastStrictMiss.length);
        });
    });

    describe('.parse()', () => {
        it('should correctly set types on path steps', () => {
            const parsed = xpath.parse('./my:*/my:name');

            const steps = parsed.expression.expression.locationPath.steps;

            const step0 = steps[0];

            assert.strictEqual(xpath.NodeTest.NODE, step0.nodeTest.type);

            const step1 = steps[1];

            assert.strictEqual(xpath.NodeTest.NAMETESTPREFIXANY, step1.nodeTest.type);
            assert.strictEqual('my', step1.nodeTest.prefix);

            const step2 = steps[2];

            assert.strictEqual(xpath.NodeTest.NAMETESTQNAME, step2.nodeTest.type);
            assert.strictEqual('my', step2.nodeTest.prefix);
            assert.strictEqual('name', step2.nodeTest.localName);
            assert.strictEqual('my:name', step2.nodeTest.name);
        });
    })

    describe('miscellaneous', () => {
        it('should create XPathExceptions that act like Errors', () => {
            try {
                xpath.evaluate('1', null, null, null);
                assert.fail(null, null, 'evaluate() should throw exception');
            } catch (e) {
                assert.ok('code' in e, 'must have a code');
                assert.ok('stack' in e, 'must have a stack');
            }
        });

        it('should expose custom types', () => {
            assert.ok(xpath.XPath, "xpath.XPath");
            assert.ok(xpath.XPathParser, "xpath.XPathParser");
            assert.ok(xpath.XPathResult, "xpath.XPathResult");

            assert.ok(xpath.Step, "xpath.Step");
            assert.ok(xpath.NodeTest, "xpath.NodeTest");

            assert.ok(xpath.OrOperation, "xpath.OrOperation");
            assert.ok(xpath.AndOperation, "xpath.AndOperation");

            assert.ok(xpath.BarOperation, "xpath.BarOperation");

            assert.ok(xpath.NamespaceResolver, "xpath.NamespaceResolver");
            assert.ok(xpath.FunctionResolver, "xpath.FunctionResolver");
            assert.ok(xpath.VariableResolver, "xpath.VariableResolver");

            assert.ok(xpath.Utilities, "xpath.Utilities");

            assert.ok(xpath.XPathContext, "xpath.XPathContext");
            assert.ok(xpath.XNodeSet, "xpath.XNodeSet");
            assert.ok(xpath.XBoolean, "xpath.XBoolean");
            assert.ok(xpath.XString, "xpath.XString");
            assert.ok(xpath.XNumber, "xpath.XNumber");
        });

        it('should work with nodes created using DOM1 createElement()', () => {
            var doc = parseXml('<book />');

            doc.documentElement.appendChild(doc.createElement('characters'));

            assert.ok(xpath.select1('/book/characters', doc));

            assert.strictEqual(xpath.select1('local-name(/book/characters)', doc), 'characters');
        });

        it('should keep the deprecated XPathContext.prototype.extend(), warning only on the first call', () => {
            var original = new xpath.XPathContext();
            original.contextNode = parseXml('<a />');
            original.caseInsensitive = true;
            original.custom = 'kept';

            var warnings = [];
            var originalWarn = console.warn;
            console.warn = (message) => warnings.push(message);

            try {
                var extended = original.extend({ caseInsensitive: false, extra: 42 });
                var extendedAgain = original.extend({});

                assert.ok(extended instanceof xpath.XPathContext, 'returns an XPathContext');
                assert.notStrictEqual(extended, original, 'returns a new context');
                assert.strictEqual(extended.contextNode, original.contextNode, 'copies existing properties');
                assert.strictEqual(extended.namespaceResolver, original.namespaceResolver, 'copies the resolvers');
                assert.strictEqual(extended.custom, 'kept', 'copies custom properties');
                assert.strictEqual(extended.caseInsensitive, false, 'newProps override copied properties');
                assert.strictEqual(extended.extra, 42, 'adds new properties');
                assert.strictEqual(original.caseInsensitive, true, 'leaves the original unchanged');
                assert.strictEqual(extendedAgain.caseInsensitive, true);

                assert.deepEqual(warnings, [
                    'xpath: XPathContext.prototype.extend() is deprecated and will be removed in a future version. Use clone() to copy an XPathContext.',
                ]);
            } finally {
                console.warn = originalWarn;
            }
        });
    });

    describe('error handling', () => {
        it('should reject unspecified expression', () => {
            for (let expr of [null, undefined, '']) {
                assert.throws(() => xpath.parse(expr), {
                    message: 'XPath expression unspecified.',
                });
            }
        });

        it('should reject non-string expression', () => {
            for (let expr of [{}, []]) {
                assert.throws(() => xpath.parse(expr), {
                    message: 'XPath expression must be a string.',
                });
            }
        });
        it('should reject non-nodes', () => {
            for (let node of ['<n />', 0, 45, true, false, [], {}]) {
                assert.throws(() => xpath.parse('/*').select({ node }), {
                    message: 'Context node does not appear to be a valid DOM node.',
                });
            }
        });

        it('should reject invalid context position and size', () => {
            var doc = parseXml('<book />');
            var invalid = [
                { position: 0 },
                { position: 2 },
                { position: 1.5, size: 2 },
                { position: '1', size: 2 },
                { position: 1, size: 0 },
                { position: 3, size: 2 },
                { position: NaN, size: 2 },
                { size: -1 },
            ];

            for (let opts of invalid) {
                assert.throws(() => xpath.parse('position()').evaluateNumber(Object.assign({ node: doc }, opts)), {
                    message: 'Context position and size must be positive integers, with position no greater than size.',
                }, JSON.stringify(opts));
            }
        });

        it('should handle unspecified nodes', () => {
            assert.throws(
                () => xpath.parse('my:field').select(), {
                message: 'Context node not found when evaluating XPath step: child::my:field',
            });

            assert.throws(
                () => xpath.parse('/*').select(), {
                message: 'Context node not found when determining document root.',
            });
        })
    });

    describe('Node type tests', () => {
        it('should correctly identify a Node of type Element', () => {
            var doc = parseXml('<book />');
            var element = doc.createElement('characters');

            assert.ok(xpath.isNodeLike(element));
            assert.ok(xpath.isElement(element));
            assert.ok(!xpath.isAttribute(doc));
        });

        it('should correctly identify a Node of type Attribute', () => {
            var doc = parseXml('<book />');
            var attribute = doc.createAttribute('name');

            assert.ok(xpath.isNodeLike(attribute));
            assert.ok(xpath.isAttribute(attribute));
            assert.ok(!xpath.isTextNode(attribute));
        });

        it('should correctly identify a Node of type Text', () => {
            var doc = parseXml('<book />');
            var text = doc.createTextNode('Harry Potter');

            assert.ok(xpath.isNodeLike(text));
            assert.ok(xpath.isTextNode(text));
            assert.ok(!xpath.isCDATASection(text));
        });

        it('should correctly identify a Node of type CDATASection', () => {
            var doc = parseXml('<book />');
            var cdata = doc.createCDATASection('Harry Potter');

            assert.ok(xpath.isNodeLike(cdata));
            assert.ok(xpath.isCDATASection(cdata));
            assert.ok(!xpath.isProcessingInstruction(cdata));
        });

        it('should correctly identify a Node of type ProcessingInstruction', () => {
            var doc = parseXml('<book />');
            var pi = doc.createProcessingInstruction('xml-stylesheet', 'href="mycss.css" type="text/css"');

            // This test fails due to a bug in @xmldom/xmldom@0.8.8
            // assert.ok(xpath.isNodeLike(pi));
            assert.ok(xpath.isProcessingInstruction(pi));
            assert.ok(!xpath.isComment(pi));
        });

        it('should correctly identify a Node of type Comment', () => {
            var doc = parseXml('<book />');
            var comment = doc.createComment('Harry Potter');

            assert.ok(xpath.isNodeLike(comment));
            assert.ok(xpath.isComment(comment));
            assert.ok(!xpath.isDocumentNode(comment));
        });

        it('should correctly identify a Node of type Document', () => {
            var doc = parseXml('<book />');

            assert.ok(xpath.isNodeLike(doc));
            assert.ok(xpath.isDocumentNode(doc));
            assert.ok(!xpath.isDocumentTypeNode(doc));
        });

        it('should correctly identify a Node of type DocumentType', () => {
            var doc = parseXml('<book />');
            var doctype = doc.implementation.createDocumentType('book', null, null);

            assert.ok(xpath.isNodeLike(doctype));
            assert.ok(xpath.isDocumentTypeNode(doctype));
            assert.ok(!xpath.isDocumentFragment(doctype));
        });

        it('should correctly identify a Node of type DocumentFragment', () => {
            var doc = parseXml('<book />');
            var fragment = doc.createDocumentFragment();

            assert.ok(xpath.isNodeLike(fragment));
            assert.ok(xpath.isDocumentFragment(fragment));
            assert.ok(!xpath.isElement(fragment));
        });

        it('should not identify a string as a Node', () => {
            assert.ok(!xpath.isNodeLike('Harry Potter'));
        });

        it('should not identify a number as a Node', () => {
            assert.ok(!xpath.isNodeLike(45));
        });

        it('should not identify a boolean as a Node', () => {
            assert.ok(!xpath.isNodeLike(true));
        });

        it('should not identify null as a Node', () => {
            assert.ok(!xpath.isNodeLike(null));
        });

        it('should not identify undefined as a Node', () => {
            assert.ok(!xpath.isNodeLike(undefined));
        });

        it('should return false, not the value, for falsy values', () => {
            for (const value of [null, undefined, 0, '', NaN]) {
                assert.strictEqual(xpath.isNodeLike(value), false, `isNodeLike(${value})`);
                assert.strictEqual(xpath.isElement(value), false, `isElement(${value})`);
                assert.strictEqual(xpath.isAttribute(value), false, `isAttribute(${value})`);
                assert.strictEqual(xpath.isArrayOfNodes(value), false, `isArrayOfNodes(${value})`);
            }
        });

        it('should not need Number.isInteger, which ES5 engines lack', () => {
            const doc = parseXml('<r><a/></r>');
            const [a] = xpath.select('/r/a', doc);
            // Restore the original property exactly (it's non-enumerable), not by assignment.
            const descriptor = Object.getOwnPropertyDescriptor(Number, 'isInteger');

            delete Number.isInteger;
            try {
                assert.strictEqual(Number.isInteger, undefined);
                assert.strictEqual(xpath.select1('/r/a', doc), a);
                assert.strictEqual(xpath.select1('.', a), a);
                assert.strictEqual(xpath.isNodeLike(a), true);
                assert.strictEqual(xpath.isElement(a), true);
            } finally {
                Object.defineProperty(Number, 'isInteger', descriptor);
            }
            assert.strictEqual(typeof Number.isInteger, 'function');
            assert.strictEqual(Object.getOwnPropertyDescriptor(Number, 'isInteger').enumerable, false);
        });

        it('should not identify an array as a Node', () => {
            assert.ok(!xpath.isNodeLike([]));
        });

        it('should identify an array of Nodes as such', () => {
            var doc = parseXml('<book />');
            var fragment = doc.createDocumentFragment();
            var nodes = [doc, fragment];

            assert.ok(xpath.isArrayOfNodes(nodes));
            assert.ok(!xpath.isNodeLike(nodes));
        });

        it('should not identify an array of non-Nodes as an array of Nodes', () => {
            var nodes = ['Harry Potter', 45];

            assert.ok(!xpath.isArrayOfNodes(nodes));
            assert.ok(!xpath.isNodeLike(nodes));
        });

        it('should not identify an array of mixed Nodes and non-Nodes as an array of Nodes', () => {
            var doc = parseXml('<book />');
            var fragment = doc.createDocumentFragment();
            var nodes = [doc, fragment, 'Harry Potter'];

            assert.ok(!xpath.isArrayOfNodes(nodes));
            assert.ok(!xpath.isNodeLike(nodes));
        });
    });
});