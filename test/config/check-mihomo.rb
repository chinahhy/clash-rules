# Offline Mihomo checks. The fixture only uses reserved IPs and locally stored rules.
require 'fileutils'
require 'json'
require 'net/http'
require 'socket'
require 'yaml'

root = File.expand_path('../..', __dir__)
core, directory = ARGV
abort "Usage: ruby #{__FILE__} MIHOMO CONFIG_DIR" unless core && directory

shared = YAML.safe_load(File.read(File.join(root, 'mihomo/config/overwrite.yaml')), aliases: true)
download = YAML.safe_load(File.read(File.join(root, 'mihomo/config/overwrite_download.yaml')))
auto = '🚀 自动优选'
group = download.fetch('proxy-groups').fetch(0)
abort 'Unexpected download groups' unless download['proxy-groups'].size == 1 && group['name'] == auto
abort 'Empty group must reject' unless group['empty-fallback'] == 'REJECT' && group['include-all-proxies']
abort 'Download DNS must use the proxy' unless download.fetch('dns').fetch('nameserver').all? { |entry| entry.end_with?("##{auto}") }
abort 'Catch-all must use the proxy' unless download['rules'].last == "MATCH,#{auto}"
abort 'Unexpected download listeners' unless download['bind-address'] == '127.0.0.1' &&
  download['allow-lan'] == false && download['tun']['enable'] == false &&
  download['external-controller'].empty? && download['mixed-port'] != shared['mixed-port']

synthetic = [
  { 'name' => '测试 日本 01', 'type' => 'socks5', 'server' => '192.0.2.10', 'port' => 1080 },
  { 'name' => '测试 美国 02', 'type' => 'trojan', 'server' => '192.0.2.20', 'port' => 443,
    'password' => 'fixture', 'sni' => 'us.fixture.invalid', 'skip-cert-verify' => false },
  { 'name' => 'Direct fixture', 'type' => 'direct' },
  { 'name' => '订阅到期 1 天', 'type' => 'socks5', 'server' => '192.0.2.30', 'port' => 1080 },
]

{ shared: shared, download: download, empty: download, filtered: download }.each do |name, template|
  config = Marshal.load(Marshal.dump(template))
  expected_reject = [:empty, :filtered].include?(name)
  scratch = File.expand_path(name.to_s, directory)
  FileUtils.mkdir_p(scratch)
  config['proxies'] = case name
                      when :empty then []
                      when :filtered then synthetic.drop(2)
                      else synthetic
                      end
  config.fetch('rule-providers').each do |tag, provider|
    source = provider['url'].split('/mihomo/rules/', 2).last
    if source != provider['url']
      filename = File.join(root, 'mihomo/rules', source)
      config['rule-providers'][tag] = { 'behavior' => 'classical', 'type' => 'file',
        'format' => 'text', 'path' => "./#{tag}.list" }
      FileUtils.cp(filename, File.join(scratch, "#{tag}.list"))
    else
      # Third-party shared-template providers are represented by reserved
      # values of the same behavior, with neither network fetches nor GeoIP DBs.
      sample = provider['behavior'] == 'ipcidr' ? '192.0.2.0/24' : 'fixture.invalid'
      config['rule-providers'][tag] = { 'behavior' => provider['behavior'], 'type' => 'inline', 'payload' => [sample] }
    end
  end
  filename = File.join(scratch, 'config.yaml')
  File.write(filename, YAML.dump(config))
  abort "#{name} config failed" unless system(core, '-t', '-d', scratch, '-f', filename)
  next if name == :shared

  # Read the actual group membership from a disposable, loopback-only process.
  # Any health checks in this process can only reach loopback.
  config['mixed-port'] = 0
  config['dns']['enable'] = false
  config['proxies'] = config['proxies'].map { |node| node.merge('server' => '127.0.0.1', 'port' => 9) }
  config['proxy-groups'][0]['url'] = 'http://127.0.0.1:9/generate_204'
  filename = File.join(scratch, 'runtime.yaml')
  File.write(filename, YAML.dump(config))

  port = TCPServer.open('127.0.0.1', 0) { |listener| listener.addr[1] }
  pid = spawn(core, '-d', scratch, '-f', filename, '-ext-ctl', "127.0.0.1:#{port}",
    '-secret', 'fixture', out: File.join(scratch, 'runtime.log'), err: [:child, :out])
  begin
    response = nil
    50.times do
      begin
        client = Net::HTTP.new('127.0.0.1', port, nil)
        client.open_timeout = 0.2
        client.read_timeout = 0.2
        response = client.get('/proxies', 'Authorization' => 'Bearer fixture')
        break
      rescue Errno::ECONNREFUSED, Errno::ECONNRESET, Net::OpenTimeout, Net::ReadTimeout
        sleep 0.1
      end
    end
    abort "Mihomo fixture controller unavailable: #{name}" unless response.is_a?(Net::HTTPSuccess)
    state = JSON.parse(response.body).fetch('proxies').fetch(auto)
    expected = expected_reject ? ['REJECT'] : synthetic.first(2).map { |node| node.fetch('name') }.sort
    abort "Unexpected #{name} group: #{state['all']}" unless state.fetch('all').sort == expected
    abort 'Empty group selected a non-reject outbound' if expected_reject && state['now'] != 'REJECT'
  ensure
    Process.kill('TERM', pid)
    Process.wait(pid)
  end
end
puts 'PASS: shared, download, empty and filtered Mihomo configurations'
