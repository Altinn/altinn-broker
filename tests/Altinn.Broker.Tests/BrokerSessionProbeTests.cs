using Altinn.Broker.API.Authentication;

using Xunit;

namespace Altinn.Broker.Tests;

public class BrokerSessionProbeTests
{
    [Fact]
    public void HasCurrentBrokerSession_WhenOnlyThePlatformCookieExists_IsFalse()
    {
        Assert.False(BrokerSessionProbe.HasCurrentBrokerSession(false, null, "person-b"));
    }

    [Fact]
    public void HasCurrentBrokerSession_WhenTheBrokerUserDiffersFromThePlatformUser_IsFalse()
    {
        Assert.False(BrokerSessionProbe.HasCurrentBrokerSession(true, "person-a", "person-b"));
    }

    [Fact]
    public void HasCurrentBrokerSession_WhenBothCookiesAreTheSameUser_IsTrue()
    {
        Assert.True(BrokerSessionProbe.HasCurrentBrokerSession(true, "person-b", "person-b"));
    }

    [Fact]
    public void HasCurrentBrokerSession_WhenThereIsNoPlatformSession_KeepsTheBrokerSession()
    {
        Assert.True(BrokerSessionProbe.HasCurrentBrokerSession(true, "person-a", null));
    }
}
