"""A loopback-only mock for checking OpenAI-compatible request formatting."""
import json,sys
from http.server import BaseHTTPRequestHandler, HTTPServer

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        assert self.path=='/v1/chat/completions'
        system, user = body['messages']
        assert system['role']=='system' and user['role']=='user'
        content = user['content']
        if isinstance(content, list):
            assert 'ONE image' in system['content']
            assert content == [
                {'type':'text','text':'{"candidates":[]}'},
                {'type':'image_url','image_url':{'url':'data:image/jpeg;base64,cHJldmlldw=='}},
            ]
            answer = '{"title":"RAM","redraw":false}'
        elif content == '{}':
            answer = '{"ok":true}'
        else:
            assert 'Translate the speech' in system['content']
            assert json.loads(content)=={'target':'zh-Hans','lines':[{'id':0,'text':'Memory'}]}
            answer = '{"lines":[{"id":0,"text":"内存"}]}'
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(json.dumps({'choices':[{'message':{'content':answer}}]}).encode())

server=HTTPServer(('127.0.0.1',0),Handler)
with open(sys.argv[1],'w') as f:
    f.write(str(server.server_port))
for _ in range(3):
    server.handle_request()
